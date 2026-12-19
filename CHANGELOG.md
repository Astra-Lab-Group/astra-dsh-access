# Changelog

All notable changes to this package are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/), and versions follow
[Semantic Versioning](https://semver.org/).

## [0.1.0-alpha.2] — 2026-12-19

### Changed

- Republished through the release workflow after the trusted publisher was
  bound, so the tarball carries a provenance attestation.

## [0.1.0-alpha.1] — 2026-12-19

### Added

- The first standalone release: the access gate, split out of the `astra-harness`
  tree — loopback and bearer-key admission ahead of DSH's own cookie gate, and an
  optional human login page (`/login`).
