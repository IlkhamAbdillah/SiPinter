import { redirect } from "next/navigation";

// Exams are created from the form at the top of the exam list.
export default function CreateExamPage() {
  redirect("/exams");
}
