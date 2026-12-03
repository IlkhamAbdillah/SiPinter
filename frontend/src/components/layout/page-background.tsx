import Image from "next/image";

import { extendedColor } from "@/utils/extendedColor";

export function PageBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ backgroundColor: extendedColor.background.canvas }}
    >
      {/* Ornamen Kanan Atas */}
      <div className="absolute -top-10  -right-[15vw] h-[75vh] w-[45vw] min-w-[300px]">
        <Image
          src="/images/bg-kanan.webp"
          alt=""
          fill
          priority
          className="object-contain object-right-top"
        />
      </div>

      {/* Ornamen Kiri Bawah */}
      <div className="absolute bottom-0 left-10 h-[45vh] w-[38vw] min-w-[260px]">
        <Image
          src="/images/bg-kiri.webp"
          alt=""
          fill
          priority
          className="object-contain object-left-bottom"
        />
      </div>
    </div>
  );
}
