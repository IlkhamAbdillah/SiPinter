import { buttonColors, buttonVariants } from "@/components/layout/Button";
import { extendedColor } from "@/utils/extendedColor";
import { Card, CardHeading, Code } from "./ui";

/** The uploads only accept files named after the exam code, so the demo exam must use this code. */
const DEMO_CODE = "demosipinter";

/** Made by ml/demo/make_demo_files.py; fake data only, because everything in /public is readable without login. */
const files = [
  { href: `/demo/${DEMO_CODE}_soal.pdf`, label: "Soal (PDF)" },
  { href: `/demo/${DEMO_CODE}_kunci.csv`, label: "Kunci jawaban (CSV)" },
  { href: `/demo/${DEMO_CODE}.zip`, label: "Lembar jawaban (ZIP)" },
];

/** Ready-made exam files, so a demo can start without preparing anything. */
export function DemoFilesCard() {
  return (
    <Card labelledBy="demo-files-heading">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <CardHeading
          id="demo-files-heading"
          title="Coba dengan data demo"
          description={
            <>
              Buat ujian dengan kode <Code>{DEMO_CODE}</Code> dan centang semua format soal, lalu unggah ketiga file
              ini di halaman ujian. Berisi 6 soal dan lembar jawaban buatan untuk NIM 01, 02, dan 03.
            </>
          }
        />
        <ul className="flex shrink-0 flex-wrap gap-2">
          {files.map((file) => (
            <li key={file.href}>
              <a
                href={file.href}
                download
                className={buttonVariants({ variant: "secondary", size: "sm" })}
                style={{ ...buttonColors.secondary, color: extendedColor.action.primary }}
              >
                {file.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
