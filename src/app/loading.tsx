export default function Loading() {
  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-ink">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="muZic" className="h-40 w-auto max-w-[480px] object-contain" />
      <div className="h-1 w-32 overflow-hidden rounded-full bg-white/10">
        <div className="h-full w-1/2 animate-pulse rounded-full bg-acid" />
      </div>
    </div>
  );
}
