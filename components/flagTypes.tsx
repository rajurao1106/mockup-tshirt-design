export const FLAG_TYPES = [
  //   { id: "feather", label: "Feather Flag" },
  //   { id: "teardrop", label: "Teardrop Flag" },
  { id: "rectangle", label: "Rectangle Flag" },
  //   { id: "razor", label: "Razor Flag" },
  //   { id: "square", label: "Square Flag" },
] as const;

export type FlagTypeId = (typeof FLAG_TYPES)[number]["id"];

/* Flag illustrations (48x48 viewBox): pole + flag shape + typical base.
   Same stroke style as the other product icons. */
const FLAG_PATH: Record<FlagTypeId, string> = {
  //   feather: "M11 37V17C11 9 15 5 22 5C30 5 34 10 34 18V32Q34 37 28 37Z",
  //   teardrop: "M11 37V16C11 4 33 4 33 16C33 27 18 34 11 37Z",
  rectangle: "M11 9H33V33H11Z",
  //   razor: "M11 6L32 11V37H11Z",
  //   square: "M12 10H36V32H12Z",
};

export function FlagTypeIcon({ id }: { id: FlagTypeId }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-full" aria-hidden="true">
      {/* square flag (commented out - sirf rectangle rakha hai)
      {id === "square" ? (
        <>
          <path d="M8 4v36M8 9h32" />
          <path d={FLAG_PATH[id]} fill="currentColor" fillOpacity=".2" />
          <path d="M2 46L14 41M2 41l12 5" />
        </>
      ) : ( */}
      <>
        <path d="M10 4v36" />
        <path d={FLAG_PATH[id]} fill="currentColor" fillOpacity=".2" />
        {/* {(id === "feather" || id === "teardrop") && <rect x="3" y="40" width="14" height="5" rx="2" />} */}
        {id === "rectangle" && <path d="M3 44h14M5 44l-1-3h12l-1 3" />}
        {/* {id === "razor" && <path d="M7 40h6l-3 6z" />} */}
      </>
      {/* )} */}
    </svg>
  );
}