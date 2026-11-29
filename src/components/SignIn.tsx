import { useQueryClient } from "@tanstack/react-query";
import type { Auth } from "firebase/auth";
import { useEffect, useState } from "react";
import type { signIn as SignInFn } from "../lib/firebase";

type State = "loading" | "ready" | "busy" | "denied" | "failed" | "unavailable";

/** The sign-in screen's button and messages. Firebase loads before the click so the popup isn't blocked. */
export function SignIn() {
  const queryClient = useQueryClient();
  const [ready, setReady] = useState<{ auth: Auth; signIn: typeof SignInFn } | null>(null);
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    let live = true;
    import("../lib/firebase")
      .then(async (m) => ({ auth: await m.prepareSignIn(), signIn: m.signIn }))
      .then(
        (r) => {
          if (!live) return;
          setReady(r);
          setState("ready");
        },
        (e) => {
          console.error(e);
          if (live) setState("unavailable");
        },
      );
    return () => {
      live = false;
    };
  }, []);

  const start = async () => {
    if (!ready) return;
    setState("busy");
    try {
      // No await before this call: the popup has to open as part of the click.
      const result = await ready.signIn(ready.auth);
      if (result === "ok") await queryClient.invalidateQueries({ queryKey: ["me"] });
      setState(result === "denied" ? "denied" : "ready");
    } catch (e) {
      console.error(e);
      setState("failed");
    }
  };

  if (state === "unavailable") return <p className="text-lo-ink">Sign-in couldn't load. Reload to try again.</p>;
  return (
    <>
      <p className="text-muted">Sign in with your work Google account. Access is limited to members of the calibration group.</p>
      {state === "denied" && <p className="text-lo-ink">That account isn't in the calibration group. Ask the group owner to add you.</p>}
      {state === "failed" && <p className="text-lo-ink">Sign-in didn't finish. Try again.</p>}
      <button type="button" className="btn w-fit px-4 py-2 text-sm" disabled={!ready || state === "busy"} onClick={start}>
        {state === "busy" ? "Signing in…" : "Sign in with Google"}
      </button>
    </>
  );
}
