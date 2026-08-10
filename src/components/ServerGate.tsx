import { useEffect, useState, type FormEvent } from "react";
import { KeyRound, LoaderCircle, Plane, RefreshCw, ServerOff } from "lucide-react";
import { App } from "../App";
import { getAuthStatus, loadServerBootstrap, login, logout, type ServerBootstrap } from "../lib/serverApi";

type GateState =
  | { status: "checking" }
  | { status: "login"; error?: string }
  | { status: "loading" }
  | { status: "ready"; bootstrap: ServerBootstrap }
  | { status: "offline"; error: string };

export function ServerGate() {
  const [state, setState] = useState<GateState>({ status: "checking" });
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setState({ status: "loading" });
    try {
      setState({ status: "ready", bootstrap: await loadServerBootstrap() });
    } catch (error) {
      const status = (error as Error & { status?: number }).status;
      setState(status === 401
        ? { status: "login" }
        : { status: "offline", error: error instanceof Error ? error.message : "无法连接内网服务器" });
    }
  };

  const check = async () => {
    setState({ status: "checking" });
    try {
      const result = await getAuthStatus();
      if (!result.authenticated) {
        setState({ status: "login" });
        return;
      }
      await load();
    } catch (error) {
      setState({ status: "offline", error: error instanceof Error ? error.message : "无法连接内网服务器" });
    }
  };

  useEffect(() => {
    void check();
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password || submitting) return;
    setSubmitting(true);
    try {
      await login(password);
      setPassword("");
      await load();
    } catch (error) {
      setState({ status: "login", error: error instanceof Error ? error.message : "登录失败" });
    } finally {
      setSubmitting(false);
    }
  };

  if (state.status === "ready") {
    return <App
      initialServerData={state.bootstrap}
      onLogout={async () => {
        await logout();
        setState({ status: "login" });
      }}
    />;
  }

  return (
    <main className="server-gate">
      <section className="server-gate-card">
        <div className="server-gate-brand"><span><Plane size={28} /></span><div><strong>Quick Tour Proposal</strong><small>内网共享版</small></div></div>
        {(state.status === "checking" || state.status === "loading") && <div className="server-gate-status">
          <LoaderCircle className="spin" size={34} />
          <strong>{state.status === "checking" ? "正在连接内网服务器" : "正在加载共享数据"}</strong>
          <span>请保持设备连接公司内网</span>
        </div>}
        {state.status === "offline" && <div className="server-gate-status server-gate-error">
          <ServerOff size={36} />
          <strong>暂时无法连接服务器</strong>
          <span>{state.error}</span>
          <button className="primary-button" onClick={() => void check()}><RefreshCw size={16} />重新连接</button>
        </div>}
        {state.status === "login" && <form className="server-login-form" onSubmit={submit}>
          <div><KeyRound size={32} /><h1>输入快速导出访问密码</h1><p>浏览器与 DMG 使用同一个内网密码。</p></div>
          <label>访问密码<input autoFocus type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>
          {state.error && <p className="server-login-error">{state.error}</p>}
          <button className="primary-button" disabled={!password || submitting} type="submit">
            {submitting ? <LoaderCircle className="spin" size={17} /> : <KeyRound size={17} />}
            {submitting ? "正在验证" : "进入工具"}
          </button>
        </form>}
      </section>
    </main>
  );
}
