const widths = ["w-full", "w-11/12", "w-10/12", "w-full", "w-9/12", "w-11/12", "w-10/12", "w-full"];

export default function AppLoading() {
  return (
    <div className="space-y-4">
      <div className="h-6 w-48 animate-pulse rounded bg-muted" />
      <div className="h-8 w-72 animate-pulse rounded bg-muted" />
      <div className="space-y-2">
        {widths.map((w, i) => (
          <div
            key={i}
            className={`h-4 animate-pulse rounded bg-muted ${w}`}
          />
        ))}
      </div>
    </div>
  );
}
