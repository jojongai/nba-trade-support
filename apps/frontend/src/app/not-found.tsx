import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 pt-32">
      <p className="num text-xs text-accent-text">404</p>
      <h1 className="mt-3 text-[22px] font-semibold tracking-tight text-ink">This page doesn&apos;t exist</h1>
      <p className="mt-2 text-[13px] text-ink-muted">The link may be out of date.</p>
      <Link href="/" className="link mt-6 inline-block text-[13px]">
        Back to home
      </Link>
    </div>
  );
}
