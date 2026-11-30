import { EntryListSkeleton } from "@/components/entries/entry-list-skeleton";

export default function Loading() {
  return (
    <div className="flex w-full max-w-[1120px] gap-10 px-5 pt-12 md:px-10 xl:px-14">
      <div className="flex min-w-0 grow animate-pulse flex-col gap-7">
        <div className="flex flex-col gap-2.5">
          <div className="h-3 w-40 rounded-md bg-border-strong" />
          <div className="h-11 w-44 rounded-lg bg-border-strong" />
        </div>
        <div className="hidden h-[106px] rounded-[18px] glass md:block" />
        <EntryListSkeleton />
      </div>
      <div className="hidden w-[320px] shrink-0 animate-pulse flex-col gap-4 pt-1.5 lg:flex">
        <div className="h-[136px] rounded-2xl glass" />
        <div className="h-[168px] rounded-2xl glass" />
      </div>
    </div>
  );
}
