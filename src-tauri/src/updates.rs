use semver::Version;
use serde::{Deserialize, Serialize};
use std::time::Duration;

const API: &str = "https://api.github.com/repos/hyczzz2018/moye/releases/latest";
const RELEASES: &str = "https://github.com/hyczzz2018/moye/releases";
const INVALID: &str = "无法识别发布信息，请稍后再试";

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    prerelease: bool,
    body: Option<String>,
    assets: Vec<Asset>,
}

#[derive(Deserialize)]
struct Asset {
    name: String,
    state: String,
}

#[derive(Debug, Serialize)]
pub struct Update {
    version: String,
    notes: String,
    url: String,
    package: Option<String>,
}

/// Only offer a newer stable release. Construct URLs locally from the validated
/// version and known package names, never from links in the release notes.
fn select(release: Release, current: &str, os: &str, arch: &str) -> Result<Option<Update>, String> {
    let tag = release.tag_name;
    let version = Version::parse(tag.strip_prefix('v').unwrap_or(&tag)).map_err(|_| INVALID)?;
    let local = Version::parse(current).map_err(|_| INVALID)?;
    if release.draft
        || release.prerelease
        || !version.pre.is_empty()
        || !version.cmp_precedence(&local).is_gt()
    {
        return Ok(None);
    }
    let suffix = match (os, arch) {
        ("macos", "x86_64" | "aarch64") => Some("universal.dmg"),
        ("windows", "x86_64") => Some("windows-x64-setup.exe"),
        ("linux", "x86_64") => Some("linux-amd64.deb"),
        _ => None,
    };
    let package = suffix
        .map(|suffix| format!("Moye-{version}-{suffix}"))
        .filter(|name| {
            release
                .assets
                .iter()
                .any(|a| a.name == *name && a.state == "uploaded")
        });
    let url = match &package {
        Some(name) => format!("{RELEASES}/download/{tag}/{name}"),
        None => format!("{RELEASES}/tag/{tag}"),
    };
    Ok(Some(Update {
        version: version.to_string(),
        notes: release.body.unwrap_or_default(),
        url,
        package,
    }))
}

/// Fetch only the public upstream release on a worker thread. No document,
/// account, or device identifiers are sent. Bound both wait time and response size.
pub fn check() -> Result<Option<Update>, String> {
    let config = ureq::Agent::config_builder()
        .user_agent("Moye-Update-Check")
        .timeout_global(Some(Duration::from_secs(12)))
        .max_redirects(0)
        .build();
    let agent: ureq::Agent = config.into();
    let mut response = agent.get(API).call().map_err(|error| match error {
        ureq::Error::StatusCode(403 | 429) => "GitHub 暂时限制访问，请稍后再试",
        _ => "无法连接 GitHub，请检查网络后重试",
    })?;
    let bytes = response
        .body_mut()
        .with_config()
        .limit(1024 * 1024)
        .read_to_vec()
        .map_err(|_| INVALID)?;
    let release = serde_json::from_slice(&bytes).map_err(|_| INVALID)?;
    select(
        release,
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS,
        std::env::consts::ARCH,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Model GitHub's published asset naming without depending on network access.
    fn release(tag: &str) -> Release {
        Release {
            tag_name: tag.into(),
            draft: false,
            prerelease: false,
            body: None,
            assets: ["universal.dmg", "windows-x64-setup.exe", "linux-amd64.deb"]
                .map(|suffix| Asset {
                    name: format!("Moye-0.10.0-{suffix}"),
                    state: "uploaded".into(),
                })
                .into(),
        }
    }

    /// Compare numeric components and select only matching, uploaded packages.
    #[test]
    fn platform_downloads() {
        for (os, arch, suffix) in [
            ("macos", "aarch64", "universal.dmg"),
            ("macos", "x86_64", "universal.dmg"),
            ("windows", "x86_64", "windows-x64-setup.exe"),
            ("linux", "x86_64", "linux-amd64.deb"),
        ] {
            let item = select(release("v0.10.0"), "0.9.9", os, arch)
                .unwrap()
                .unwrap();
            assert_eq!(
                item.url,
                format!("{RELEASES}/download/v0.10.0/Moye-0.10.0-{suffix}")
            );
        }
    }

    /// Ignore downgrades, build metadata, drafts and previews, and reject non-version tags.
    #[test]
    fn stable_versions_only() {
        for tag in ["v0.4.0", "0.4.2", "0.4.2+build", "v0.5.0-beta.1"] {
            assert!(
                select(release(tag), "0.4.2", "macos", "aarch64")
                    .unwrap()
                    .is_none()
            );
        }
        for draft in [false, true] {
            let mut item = release("v1.0.0");
            item.draft = draft;
            item.prerelease = !draft;
            assert!(select(item, "0.4.2", "macos", "aarch64").unwrap().is_none());
        }
        assert!(select(release("../other"), "0.4.2", "linux", "x86_64").is_err());
    }

    /// Fall back to the release page when no compatible installer is ready.
    #[test]
    fn missing_package() {
        let mut item = release("v0.10.0");
        item.assets[0].state = "starter".into();
        let update = select(item, "0.4.2", "macos", "aarch64").unwrap().unwrap();
        assert!(update.package.is_none());
        assert_eq!(update.url, format!("{RELEASES}/tag/v0.10.0"));
    }

    /// Optional live smoke check, independent of the local version.
    #[test]
    #[ignore = "requires GitHub connectivity"]
    fn live_release() {
        check().unwrap();
    }
}
