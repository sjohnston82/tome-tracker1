export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 pt-6 pb-12">
      <div className="auth-panel w-full max-w-md">{children}</div>
    </div>
  );
}
