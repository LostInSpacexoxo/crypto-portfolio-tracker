# Local commit metadata in this workspace

This workspace exposes the original `.git` directory as read-only. Creating its `index.lock` fails with a read-only filesystem error. The implementation therefore keeps a separate local Git database in the ignored `.local-git/` directory, on branch `main`, without a remote.

Inspect the commits and working tree with:

```sh
git --git-dir=.local-git --work-tree=. log --oneline
git --git-dir=.local-git --work-tree=. status --short
```

A normal `git status` still uses the original, empty `.git` database. The source files themselves are in the requested workspace. To carry the local history elsewhere, create a bundle once the destination is writable:

```sh
git --git-dir=.local-git bundle create /path/to/portfolio-history.bundle main
```

No remote was added, no repository was created on a hosting service, and nothing was pushed or deployed.
