# Git & GitHub Workflow Guide — Git Flow

A practical reference for working with **Git Flow**: a branching model with two
long-lived branches (`main`, `development`) and three kinds of short-lived branches
(`feature/*`, `release/*`, `hotfix/*`). Suited to projects with **scheduled,
versioned releases**.

> If you ship continuously (deploy every merge), prefer GitHub Flow / trunk-based
> development instead — Git Flow's release branches add overhead you won't need.

---

## 1. The branches

| Branch | Lives | Branches from | Merges into | Tagged? |
|---|---|---|---|---|
| `main` | forever | — | — | ✅ every release |
| `development` | forever | `main` (once) | — | no |
| `feature/*` | short | `development` | `development` | no |
| `release/*` | short | `development` | `main` **and** `development` | ✅ (on `main`) |
| `hotfix/*` | short | `main` | `main` **and** `development` | ✅ (on `main`) |
| `bugfix/*` (optional) | short | `development` | `development` | no |

**Golden rules**
- `main` = production. Only release/hotfix merges land here, always tagged.
- `development` = integration. Everything for the next release accumulates here.
- Release & hotfix branches **merge into two places** — forgetting the
  back-merge into `development` is the #1 Git Flow mistake (fixes get lost next release).

---

## 2. Big picture

```mermaid
gitGraph
   commit id: "init"
   branch development
   commit id: "dev setup"
   branch feature/login
   commit id: "login UI"
   commit id: "login API"
   checkout development
   merge feature/login
   branch release/1.2.0
   commit id: "bump 1.2.0"
   checkout main
   merge release/1.2.0 tag: "v1.2.0"
   checkout development
   merge release/1.2.0
   checkout main
   branch hotfix/1.2.1
   commit id: "patch crash"
   checkout main
   merge hotfix/1.2.1 tag: "v1.2.1"
   checkout development
   merge hotfix/1.2.1
```

Lane view (if Mermaid doesn't render):

```
                    tag v1.2.0        tag v1.2.1
main     ───●──────────────●───────────────●─────────►  (production)
             \            ↗ ↖             ↗ ↖
release       \   release/1.2.0            \  (back-merge)
               \        ↗   ↘               \
development  ───●───●──────●─────●───────────────●────────►  (integration)
             \ ↗                    hotfix branches off main,
feature   feature/login             merges to BOTH main + development
```

---

## 3. One-time setup

```bash
git clone git@github.com:org/repo.git && cd repo
git config user.name "Your Name" && git config user.email "you@example.com"

# development should already exist; track it locally
git checkout development
```

Optional: the **git-flow CLI extension** wraps these steps (`brew install git-flow-avh`):
```bash
git flow init          # set branches: production=main, development=development,
                       # prefixes feature/, release/, hotfix/ (git-flow defaults to
                       # "develop" — enter "development" when prompted)
```
Every section below shows the **raw git** commands first, with the `git flow`
shortcut where one exists.

---

## 4. Feature workflow

Branch from `development`, PR back into `development`. Never touches `main`.

```mermaid
gitGraph
   commit
   branch development
   commit
   branch feature/avatar-upload
   commit id: "form"
   commit id: "validation"
   checkout development
   merge feature/avatar-upload
```

**Step 1 — Get the latest `development`.**
```bash
git checkout development     # switch to the development branch
git pull --ff-only           # download the newest commits from GitHub
```
Always start from an up-to-date `development` so you build on the latest work.
`--ff-only` means "only update if it's clean." If it errors, your local
`development` has drifted — ask before forcing anything.

**Step 2 — Create your feature branch.**
```bash
git checkout -b feature/avatar-upload   # create a branch and switch to it (-b = create)
```
You now work in isolation; nothing here affects `development` until you merge.
Name it `feature/<short-description>`.

**Step 3 — Do the work and commit in small pieces.**
```bash
git add -p                              # review & stage your changes chunk by chunk
git commit -m "feat(profile): add avatar upload"
```
Commit often — one logical change per commit. `git add -p` walks you through each
change so you confirm what you're committing. Repeat as you work.

**Step 4 — Keep your branch up to date with `development`.**
```bash
git fetch origin             # check GitHub for new commits (doesn't change your files yet)
git merge origin/development # bring those new commits into your branch
```
Teammates merge their own features into `development` while you work; pull them in
every day or two so you avoid a giant conflict later. We **merge, not rebase**, so
your history and PR comments stay intact. If the merge reports a conflict, don't
panic — follow the steps in [§10 Merge conflicts](#10-merge-conflicts).

**Step 5 — Push your branch to GitHub.**
```bash
git push -u origin feature/avatar-upload
```
`-u` links your local branch to GitHub's copy, so next time you can just type
`git push`.

**Step 6 — Open a pull request into `development`.**
```bash
gh pr create --base development --fill   # or click "Compare & pull request" on GitHub
```
`--base development` means "merge my branch **into** `development`." Write a clear
description, link the issue (`Closes #123`), and request a reviewer.

**Step 7 — Address review feedback.**
```bash
git add -p && git commit -m "fix: address review comments"
git push
```
Each push updates the PR automatically; reviewers see exactly what changed. Re-request
review when ready.

**Step 8 — Merge and clean up.**
Once approved and CI is green, on GitHub click **"Create a merge commit"** (not
"Squash" or "Rebase" — a merge commit keeps your commits and the review conversation
intact). Then tidy up locally:
```bash
git checkout development && git pull --ff-only   # pull your just-merged work down
git branch -d feature/avatar-upload              # delete the local branch
```
GitHub offers a button to delete the remote branch right after merging.

---

## 5. Release workflow

When `development` has everything for the next version, cut a `release/*` branch.
Only stabilization (version bump, changelog, last-minute bug fixes) happens here —
**no new features**. It merges into **`main` (tagged)** and back into **`development`**.

```mermaid
gitGraph
   commit
   branch development
   commit id: "features done"
   branch release/1.3.0
   commit id: "bump + changelog"
   commit id: "fix rc bug"
   checkout main
   merge release/1.3.0 tag: "v1.3.0"
   checkout development
   merge release/1.3.0
```

**Step 1 — Make sure `development` is ready and current.**
```bash
git checkout development && git pull --ff-only
```
Everything meant for this version should already be merged into `development`. After
you cut the release branch, only stabilization goes on it — **no new features**.

**Step 2 — Create the release branch, named after the version.**
```bash
git checkout -b release/1.3.0
```
Pick the version with SemVer (see §9): new features shipped → bump the middle
number (`1.2.x` → `1.3.0`).

**Step 3 — Prepare the release.**
```bash
# edit the version in package.json, update CHANGELOG.md, fix release-blocking bugs only
git commit -am "chore(release): 1.3.0"
```
`-am` stages already-tracked files and commits in one step. Resist adding
features here — only fixes that block shipping.

**Step 4 — Push and open a PR into `main` for the final review.**
```bash
git push -u origin release/1.3.0
gh pr create --base main --fill
```

**Step 5 — Merge into `main` and tag the release.**
```bash
git checkout main && git pull --ff-only
git merge --no-ff release/1.3.0          # --no-ff forces a visible "merge point" in history
git tag -a v1.3.0 -m "Release 1.3.0"     # bookmark this exact commit as the release
git push origin main --tags              # push main AND the new tag to GitHub
```
The tag `v1.3.0` is a permanent marker of what shipped — that's what you deploy.

**Step 6 — Back-merge into `development` (do not skip this).**
```bash
git checkout development
git merge --no-ff release/1.3.0
git push origin development
```
The version bump and any fixes made on the release branch must flow back into
`development`, or they'll silently vanish from the next release. **This is the
single most-forgotten step in Git Flow.**

**Step 7 — Delete the release branch.**
```bash
git branch -d release/1.3.0                      # delete locally
git push origin --delete release/1.3.0           # delete on GitHub
```

> **Shortcut:** the git-flow CLI does steps 5–7 in one command:
> `git flow release finish 1.3.0`. Use `--no-ff` on release/hotfix merges either way,
> so the merge point stays visible in history.

---

## 6. Hotfix workflow

An urgent production fix that can't wait for the next release. Branch from
**`main`**, bump the **patch** version, merge into **`main` (tagged)** and
**`development`**.

```mermaid
gitGraph
   commit tag: "v1.3.0"
   branch development
   commit
   checkout main
   branch hotfix/1.3.1
   commit id: "fix payment crash"
   checkout main
   merge hotfix/1.3.1 tag: "v1.3.1"
   checkout development
   merge hotfix/1.3.1
```

**Step 1 — Start from production (`main`), fully up to date.**
```bash
git checkout main && git pull --ff-only
```
A hotfix repairs something already live, so it branches off `main` — not
`development`.

**Step 2 — Create the hotfix branch; bump only the last (patch) number.**
```bash
git checkout -b hotfix/1.3.1             # 1.3.0 → 1.3.1
```

**Step 3 — Make the fix and commit.**
```bash
# edit the code, bump the version number in package.json
git commit -am "fix(payment): guard null cart on checkout"
```
Keep it minimal — fix only the urgent problem, nothing else.

**Step 4 — Push and open a PR into `main`.**
```bash
git push -u origin hotfix/1.3.1
gh pr create --base main --fill
```

**Step 5 — Merge into `main` and tag it.**
```bash
git checkout main && git pull --ff-only
git merge --no-ff hotfix/1.3.1
git tag -a v1.3.1 -m "Hotfix 1.3.1"
git push origin main --tags              # this tagged commit is what you deploy
```

**Step 6 — Back-merge into `development` so the fix isn't lost.**
```bash
git checkout development && git merge --no-ff hotfix/1.3.1
git push origin development
```

**Step 7 — Delete the hotfix branch.**
```bash
git branch -d hotfix/1.3.1 && git push origin --delete hotfix/1.3.1
```

> **Shortcut:** `git flow hotfix finish 1.3.1` does steps 5–7.
>
> **If a `release/*` branch is currently open,** back-merge the hotfix into that
> **release branch** in step 6 instead of `development` — the release will carry the
> fix into `development` when it finishes.

---

## 7. Commits

- **Atomic**: one logical change per commit.
- **Imperative mood**: "add", "fix", "remove".
- **Conventional Commits** (enables automated changelogs / semver):
  ```
  <type>(<scope>): <subject>

  <body: the WHY>

  Closes #123
  BREAKING CHANGE: <what broke and the migration>
  ```
  Types: `feat, fix, docs, style, refactor, perf, test, build, ci, chore`.

---

## 8. Keeping a branch current

```bash
git fetch origin
git merge origin/development     # bring the base into your branch — merge, not rebase
```
- **Merge, don't rebase, PR branches.** Rebasing rewrites commit SHAs and requires
  a force-push, which makes GitHub mark review comments as outdated and drops their
  diff context — merging keeps the PR **conversation history** intact.
- Release & hotfix branches likewise integrate via `--no-ff` **merge** (and are
  back-merged), never rebased.
- Don't force-push shared branches. The default is: don't force-push at all.

---

## 9. Versioning (SemVer) — how Git Flow tags map

`vMAJOR.MINOR.PATCH`:
- **MAJOR** — breaking change → usually a `release/2.0.0`.
- **MINOR** — new features, backward-compatible → `release/1.3.0`.
- **PATCH** — bug fix → `release/1.2.4` or a `hotfix/1.2.4`.

Tag only on `main`, at the moment the release/hotfix merges in.

---

## 10. Merge conflicts

```bash
git merge origin/development         # merge the base in
# resolve <<<<<<< ======= >>>>>>> markers in your editor
git add <resolved-file>
git merge --continue                 # finish the merge
git merge --abort                    # bail out safely
```
Re-run tests after resolving — a clean textual merge can still be semantically broken.

---

## 11. Recovery toolkit

| Situation | Command |
|---|---|
| Unstage a file | `git restore --staged <file>` |
| Discard local edits | `git restore <file>` |
| Fix last (unpushed) commit | `git commit --amend` |
| Undo last commit, keep work | `git reset --soft HEAD~1` |
| Undo a **public** commit | `git revert <sha>` |
| Park work to switch tasks | `git stash push -m "wip"` → `git stash pop` |
| Recover a "lost" commit | `git reflog` then `git checkout <sha>` |

**Never** `reset --hard` or `push --force` a shared branch.

---

## 12. Pull Request template

Save this as **`.github/pull_request_template.md`** in the repo — GitHub pre-fills
every new PR with it.

```markdown
## Summary
<!-- What does this PR do, and why? 1–3 sentences. -->

## Type of change
- [ ] feat — new feature
- [ ] fix — bug fix
- [ ] hotfix — urgent production fix
- [ ] refactor / chore / docs

## Target branch
- [ ] `development` (feature / bugfix)
- [ ] `main` (release / hotfix — remember the back-merge into `development`)

## Related
Closes #

## How to test
<!-- Steps for a reviewer to verify. Include commands / URLs. -->
1.
2.

## Screenshots / recordings
<!-- For UI changes: before / after. Delete if N/A. -->

## Checklist
- [ ] Branched from the correct base and targets the correct branch
- [ ] Follows commit conventions; commits are atomic
- [ ] Self-reviewed the diff; no debug code / secrets
- [ ] Tests added/updated and passing locally
- [ ] Lint / build / CI green
- [ ] Docs / CHANGELOG updated if needed
- [ ] Breaking changes documented (migration notes)
```

> Tip: add branch-specific templates via
> `?template=feature.md` query params, or a single template like the above with a
> "Target branch" checklist that reminds people about the `main` back-merge.

---

## 13. Cheat sheet

```bash
# feature
git checkout development && git pull --ff-only
git checkout -b feature/x
git add -p && git commit -m "feat: ..."
git fetch origin && git merge origin/development
git push -u origin feature/x && gh pr create --base development --fill
# → merge (create a merge commit) into development, delete branch

# release
git checkout development && git pull --ff-only && git checkout -b release/1.3.0
git commit -am "chore(release): 1.3.0"
git checkout main && git merge --no-ff release/1.3.0 && git tag -a v1.3.0 -m "1.3.0"
git checkout development && git merge --no-ff release/1.3.0
git push origin main development --tags

# hotfix
git checkout main && git pull --ff-only && git checkout -b hotfix/1.3.1
git commit -am "fix: ..."
git checkout main && git merge --no-ff hotfix/1.3.1 && git tag -a v1.3.1 -m "1.3.1"
git checkout development && git merge --no-ff hotfix/1.3.1
git push origin main development --tags
```
