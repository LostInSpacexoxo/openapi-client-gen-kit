The Rust source archive lets the offline integration test build from an empty Cargo home. It contains the locked registry sources, their Cargo checksums and upstream licenses. The archive is excluded from npm packages and generated projects.

To refresh the archive after changing the lockfile, run from the repository root with GNU tar:

```sh
vendor=$(mktemp -d)
cargo vendor --locked --versioned-dirs --manifest-path templates/rust/Cargo.toml "$vendor"
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -C "$vendor" -czf test/fixtures/rust-sources.tar.gz .
```
