import { DM_Mono, Instrument_Sans } from "next/font/google";

export const fontHomeSans = Instrument_Sans({
  subsets: ["latin"],
  axes: ["wdth"],
});

export const fontHomeMono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
});
