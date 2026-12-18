"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { passwordSchema, PASSWORD_MIN_LENGTH, PASSWORD_REQUIREMENTS } from "@/lib/auth/validation";

export default function RegisterPage() {
  const { register, loading, error, continuation } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [validationError, setValidationError] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setValidationError("");
    if (password !== confirmPassword) {
      setValidationError("Passwords do not match");
      return;
    }
    const validation = passwordSchema.safeParse(password);
    if (!validation.success) {
      setValidationError(validation.error.issues[0].message);
      return;
    }
    if (await register(email, password)) { setEmail(''); setPassword(''); setConfirmPassword(''); }
  };

  return (
    <div className="space-y-8">
      <div className="text-center">
        <h1 className="text-3xl font-bold">Create your account</h1>
        <p className="text-gray-600 mt-2">
          Start building your personal library
        </p>
      </div>
      {continuation && <p role="status" className="rounded-lg bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200 p-4 text-sm">{continuation.message}{' '}<a href={continuation.href} className="underline font-medium">Continue</a></p>}
      <form onSubmit={handleSubmit} className="space-y-6">
        {(validationError || error) && (
          <div className="bg-red-50 text-red-600 p-4 rounded-lg text-sm">
            {validationError || error}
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
          minLength={PASSWORD_MIN_LENGTH}
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
        <Input
          label="Confirm Password"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          required
        />
        <p className="text-xs text-gray-500">
          {PASSWORD_REQUIREMENTS}
        </p>
        <Button type="submit" className="w-full" loading={loading}>
          Create account
        </Button>
      </form>
      <p className="text-center text-sm text-gray-600">
        Already have an account?{" "}
        <Link href="/login" className="text-blue-600 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
