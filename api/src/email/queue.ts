import type { Job, Queue } from "pg-boss";
import { boss } from "../jobs/boss";
import { type Email, mailer } from "./mailer";

export const EMAIL_QUEUE = "email-send";
export const EMAIL_FAILED_QUEUE = "email-failed";

// A job holds the whole email, including invitation and reset links. Deleting finished jobs
// after an hour keeps those links from sitting in the database.
const DELETE_FINISHED_AFTER_SECONDS = 60 * 60;

// Brevo can be down for a while. Five retries, doubling from 30 seconds, cover about 15 minutes.
const emailQueueOptions = {
  retryLimit: 5,
  retryDelay: 30,
  retryBackoff: true,
  deadLetter: EMAIL_FAILED_QUEUE,
  deleteAfterSeconds: DELETE_FINISHED_AFTER_SECONDS,
} satisfies Omit<Queue, "name">;

// An object rather than a bare function so tests can spyOn(emails, "queue").
export const emails = {
  async queue(email: Email) {
    await boss.send(EMAIL_QUEUE, email);
  },
};

// Throws when Brevo refuses, so pg-boss marks the job failed and retries it.
export async function deliverEmails(jobs: Job<Email>[]) {
  for (const job of jobs) await mailer.send(job.data);
}

// createQueue fails for a queue that already exists, and the API restarts often.
async function ensureQueue(name: string, options: Omit<Queue, "name">) {
  if (!(await boss.getQueue(name))) await boss.createQueue(name, options);
}

export async function startEmailWorker() {
  await ensureQueue(EMAIL_FAILED_QUEUE, { deleteAfterSeconds: DELETE_FINISHED_AFTER_SECONDS });
  await ensureQueue(EMAIL_QUEUE, emailQueueOptions);
  await boss.work<Email>(EMAIL_QUEUE, deliverEmails);
  // The operator alert until monitoring arrives in Stage 5. The recipient and the link stay out
  // of the log; the job id finds the email in pgboss.job for the next hour.
  await boss.work<Email>(EMAIL_FAILED_QUEUE, async (jobs) => {
    for (const job of jobs) {
      console.error({
        source: "email",
        message: "Email not delivered after every retry",
        jobId: job.id,
        subject: job.data.subject,
      });
    }
  });
}
