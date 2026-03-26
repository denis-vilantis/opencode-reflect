export interface GitStatus {
  isRepo: boolean
  isDirty: boolean
  staged: number
  modified: number
  untracked: number
}

export async function getGitStatus(cwd: string): Promise<GitStatus> {
  const defaultResult: GitStatus = {
    isRepo: false,
    isDirty: false,
    staged: 0,
    modified: 0,
    untracked: 0,
  }

  try {
    const proc = Bun.spawn({
      cmd: ["git", "status", "--porcelain"],
      cwd,
    })

    const output = await new Response(proc.stdout).text()
    const exitCode = await proc.exited

    if (exitCode !== 0) {
      return defaultResult
    }

    if (!output.trim()) {
      return {
        isRepo: true,
        isDirty: false,
        staged: 0,
        modified: 0,
        untracked: 0,
      }
    }

    const lines = output.trim().split("\n")
    let staged = 0
    let modified = 0
    let untracked = 0

    for (const line of lines) {
      if (line.length < 2) continue

      const indexStatus = line[0]
      const workTreeStatus = line[1]

      if (indexStatus === "?" && workTreeStatus === "?") {
        untracked++
        continue
      }

      if (indexStatus !== " " && indexStatus !== "?") {
        staged++
      }

      if (workTreeStatus === "M") {
        modified++
      }
    }

    return {
      isRepo: true,
      isDirty: staged > 0 || modified > 0 || untracked > 0,
      staged,
      modified,
      untracked,
    }
  } catch {
    return defaultResult
  }
}

export async function hasUncommittedChanges(cwd: string): Promise<boolean> {
  const status = await getGitStatus(cwd)
  return status.isDirty
}
