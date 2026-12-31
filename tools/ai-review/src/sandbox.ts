import { statSync } from "node:fs";

export interface Launch {
  command: string;
  args: string[];
  env: NodeJS.ProcessEnv;
}

/** 子プロセスのこの fd にトークンを書く。環境変数に置くと /proc/*\/environ から読めるため。 */
export const TOKEN_FD = 3;

const PASSED_ENV = ["LANG", "LC_ALL", "TZ"];

function exists(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false }) !== undefined;
}

/**
 * bin を bubblewrap の中で動かす。見えるのは PR のチェックアウト (/pr、読み取り専用)、bin、/usr、
 * 通信に要る /etc の一部だけ。PID の名前空間も分け、外のプロセスは /proc に出ない。
 */
export function sandboxed(
  bin: string,
  dir: string,
  args: string[],
  source: NodeJS.ProcessEnv,
): Launch {
  const env: NodeJS.ProcessEnv = {
    PATH: "/usr/bin",
    HOME: "/tmp",
    ENABLE_CLAUDEAI_MCP_SERVERS: "false",
    CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR: String(TOKEN_FD),
  };
  for (const name of PASSED_ENV) {
    if (source[name] !== undefined) env[name] = source[name];
  }
  const ro = (path: string, at = path) => ["--ro-bind", path, at];
  const bwrap = [
    "--unshare-all",
    "--share-net",
    "--die-with-parent",
    "--new-session",
    ...ro("/usr"),
    ...["bin", "lib", "lib64"].flatMap((name) => ["--symlink", `usr/${name}`, `/${name}`]),
    ...ro("/etc/ssl"),
    ...ro("/etc/hosts"),
    ...ro("/etc/resolv.conf"),
    ...["--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp"],
    ...ro(bin, "/claude"),
    ...ro(dir, "/pr"),
    ...(exists(`${dir}/.git`) ? ["--tmpfs", "/pr/.git"] : []),
    ...["--remount-ro", "/", "--chdir", "/pr", "--", "/claude"],
  ];
  return { command: "bwrap", args: [...bwrap, ...args], env };
}
