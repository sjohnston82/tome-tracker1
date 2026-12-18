"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type AuthResult = { user?: { id?: string }; authenticated?: boolean; message?: string; error_code?: string };
type Continuation = { href: string; message: string };
const existingAccount = "An account with this email already exists. Sign in or reset your password.";
const uncertainSignup = "We couldn't confirm signup. Your account may already have been created. Try signing in with the same email and password before trying again.";

export function useAuth() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [continuation, setContinuation] = useState<Continuation | null>(null);
  const pending = useRef(false);

  // A navigation failure must never turn a confirmed account/session into a failed signup.
  const continueTo = (href: string, message: string) => {
    try { router.push(href); router.refresh(); }
    catch { setContinuation({ href, message }); }
  };
  const recoverSignup = async (email: string, password: string) => {
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
      });
      const data: AuthResult = await response.json();
      if (!response.ok || !data.user?.id) return false;
      continueTo("/library", "You're signed in. Continue to your library.");
      return true;
    } catch { return false; }
  };

  const register = async (email: string, password: string) => {
    if (pending.current) return false;
    pending.current = true; setLoading(true); setError(null); setContinuation(null);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
      });
      const data: AuthResult = await response.json();
      if (!response.ok) {
        // Verify the submitted credentials before recovering an interrupted signup.
        if (data.error_code === 'EMAIL_EXISTS' || response.status >= 500) {
          if (await recoverSignup(email, password)) return true;
          setError(data.error_code === 'EMAIL_EXISTS' ? existingAccount : uncertainSignup);
        } else setError(data.message || "Signup could not be completed. Please check your details.");
        return false;
      }
      if (!data.user?.id) throw new Error('Unconfirmed signup response');
      if (data.authenticated === false) {
        continueTo("/login?registered=1", "Your account was created. Continue to sign in with your new credentials.");
      } else continueTo("/library", "Your account was created and you're signed in. Continue to your library.");
      return true;
    } catch {
      if (await recoverSignup(email, password)) return true;
      setError(uncertainSignup);
      return false;
    } finally { pending.current = false; setLoading(false); }
  };

  const login = async (email: string, password: string) => {
    if (pending.current) return false;
    pending.current = true; setLoading(true); setError(null); setContinuation(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
      });
      const data: AuthResult = await response.json();
      if (!response.ok) { setError(data.message || "Sign-in could not be completed."); return false; }
      if (!data.user?.id) throw new Error('Unconfirmed sign-in response');
      // Continuation links must stay on this site, including after a navigation failure.
      const redirect = new URLSearchParams(window.location.search).get("redirect");
      let destination = "/library";
      if (redirect?.startsWith('/')) {
        try {
          const target = new URL(redirect, window.location.origin);
          if (target.origin === window.location.origin) destination = target.pathname + target.search + target.hash;
        } catch { /* Keep the library destination if a return URL is malformed. */ }
      }
      continueTo(destination, "You're signed in. Continue to your library.");
      return true;
    } catch { setError("We couldn't confirm sign-in. Please check your connection and try again."); return false; }
    finally { pending.current = false; setLoading(false); }
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login"); router.refresh();
  };

  return { loading, error, continuation, register, login, logout, clearError: () => setError(null) };
}
