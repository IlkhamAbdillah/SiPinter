import { redirect } from "next/navigation";

// Answer sheets are uploaded from each exam's page.
export default function AnswerSheetsPage() {
  redirect("/exams");
}
