import { EntryListSkeleton } from "@/components/entries/entry-list-skeleton";

export default function Loading() {
  return (
    <div className="flex w-full max-w-[800px] animate-pulse flex-col gap-6 px-5 pt-12 md:px-10">
      <div className="flex flex-col gap-2.5">
        <div className="h-3 w-40 rounded-md bg-border-strong" />
        <div className="h-11 w-48 rounded-lg bg-border-strong" />
      </div>
      <div className="h-[52px] rounded-2xl glass" />
      <EntryListSkeleton groups={2} />
    </div>
  );
}
