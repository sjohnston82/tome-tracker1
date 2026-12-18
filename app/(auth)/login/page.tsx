"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const { login, loading, error, continuation } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [cacheWarning, setCacheWarning] = useState(false);
  const [registered, setRegistered] = useState(false);
  useEffect(() => { const params = new URLSearchParams(window.location.search); setCacheWarning(params.get('cacheWarning') === '1'); setRegistered(params.get('registered') === '1'); }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (await login(email, password)) { setEmail(''); setPassword(''); }
  };

  return (
    <div className="space-y-8">
      <div className="text-center">
        <h1 className="text-3xl font-bold">Welcome back</h1>
        <p className="text-gray-600 mt-2">Sign in to your library</p>
      </div>
      {registered && <p role="status" className="rounded-lg bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200 p-4 text-sm">Your account was created. Sign in with the email and password you just chose.</p>}
      {continuation && <p role="status" className="rounded-lg bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200 p-4 text-sm">{continuation.message}{' '}<a href={continuation.href} className="underline font-medium">Continue</a></p>}
      <form onSubmit={handleSubmit} className="space-y-6">
        {cacheWarning && <p role="alert" className="text-sm text-amber-700">Your account action completed, but some offline files could not be cleared on this device. You can remove them using your browser’s site-data controls.</p>}
        {error && (
          <div className="bg-red-50 text-red-600 p-4 rounded-lg text-sm">
            {error}
          </div>
        )}
        <Input
          label="Email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <Input
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
        <div className="text-right">
          <Link
            href="/forgot-password"
            className="text-sm text-blue-600 hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <Button type="submit" className="w-full" loading={loading}>
          Sign in
        </Button>
      </form>
      <p className="text-center text-sm text-gray-600">
        Don&apos;t have an account?{" "}
        <Link href="/register" className="text-blue-600 hover:underline">
          Sign up
        </Link>
      </p>
    </div>
  );
}
