import { redirect } from "next/navigation";

// Exams are created from the "Tambah ujian" dialog on the exam list.
export default function CreateExamPage() {
  redirect("/exams");
}
