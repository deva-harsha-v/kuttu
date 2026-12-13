import Link from "next/link";
import { Scissors, CalendarCheck } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-dvh register-paper flex flex-col items-center justify-center px-5 py-10 text-center">
      <div className="w-full max-w-md rounded-3xl border-2 border-[#E7E0D2] bg-white p-6 shadow-sm space-y-5">
        <div className="mx-auto flex h-18 w-18 items-center justify-center rounded-2xl bg-[#6B1D2F] text-[#EAB308]">
          <Scissors className="h-9 w-9" />
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-black uppercase tracking-widest text-[#6B1D2F] tabular-nums">
            404
          </p>
          <h1 className="text-2xl font-black text-[#1E1B4B]">
            Page not found
          </h1>
          <p className="text-lg font-extrabold text-[#6B1D2F]">
            పేజీ కనుగొనబడలేదు
          </p>
          <p className="text-sm font-medium text-[#1E1B4B]/70 pt-1">
            The register page you are looking for does not exist or has moved.
          </p>
        </div>

        <Link
          href="/today"
          className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] px-5 text-base font-black text-[#1E1B4B] shadow-xs active:scale-95 transition"
        >
          <CalendarCheck className="h-5 w-5 shrink-0" />
          <span>Back to Today / ఈరోజు జాబితాకు వెళ్ళండి</span>
        </Link>
      </div>
    </div>
  );
}
