export function Select({ label, ...props }: React.ComponentProps<"select"> & { label: string }) {
  return (
    <label className="flex flex-col gap-1">
      {label}
      <span className="relative flex">
        <select
          {...props}
          className="min-h-11 w-full appearance-none rounded-md border-[1.5px] border-control bg-surface pr-10 pl-3 aria-invalid:border-warning"
        />
        <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 fill-none stroke-current stroke-2">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </span>
    </label>
  );
}
