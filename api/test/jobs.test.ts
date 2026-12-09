import { afterEach, expect, spyOn, test } from "bun:test";
import { type Email, mailer } from "../src/email/mailer";
import {
  deliverEmails,
  EMAIL_FAILED_QUEUE,
  EMAIL_QUEUE,
  emails,
  startEmailWorker,
} from "../src/email/queue";
import { boss } from "../src/jobs/boss";

// test/setup.ts starts pg-boss for every test file. These tests add workers and remove them after.
const sendSpy = spyOn(mailer, "send");
afterEach(() => sendSpy.mockReset());

const testEmail = (): Email => ({
  to: "marcus@example.com",
  // A unique subject picks this test's email out of any other queued during the run.
  subject: `Test ${crypto.randomUUID()}`,
  text: "Hello",
  html: "<p>Hello</p>",
});

// Jobs run in the background, so wait until the check passes or the time runs out.
async function eventually(check: () => boolean, timeoutMs = 15_000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("Timed out waiting for the job");
    await Bun.sleep(100);
  }
}

test("a queued email is sent by the worker", async () => {
  sendSpy.mockResolvedValue(undefined);
  await startEmailWorker();
  const email = testEmail();
  await emails.queue(email);
  await eventually(() => sendSpy.mock.calls.some(([sent]) => sent.subject === email.subject));
  expect(sendSpy).toHaveBeenCalledWith(email);
  await boss.offWork(EMAIL_QUEUE);
  await boss.offWork(EMAIL_FAILED_QUEUE);
});

test("the email queue retries with backoff, hands failures on and deletes finished jobs", async () => {
  await startEmailWorker();
  expect(await boss.getQueue(EMAIL_QUEUE)).toMatchObject({
    retryLimit: 5,
    retryDelay: 30,
    retryBackoff: true,
    deadLetter: EMAIL_FAILED_QUEUE,
    deleteAfterSeconds: 3600,
  });
  expect(await boss.getQueue(EMAIL_FAILED_QUEUE)).toMatchObject({ deleteAfterSeconds: 3600 });
  await boss.offWork(EMAIL_QUEUE);
  await boss.offWork(EMAIL_FAILED_QUEUE);
});

// The email queue waits 30 seconds before its first retry, too slow for a test. A throwaway
// queue with no delay proves the same pg-boss behaviour on Bun with the real send handler.
test("pg-boss on Bun retries a failed send, then moves the job to the dead letter queue", async () => {
  const queue = `test-retry-${crypto.randomUUID()}`;
  const failedQueue = `${queue}-failed`;
  await boss.createQueue(failedQueue);
  await boss.createQueue(queue, { retryLimit: 1, retryDelay: 0, deadLetter: failedQueue });
  sendSpy.mockRejectedValue(new Error("Brevo rejected the email with status 503"));
  const deadSubjects: string[] = [];
  await boss.work<Email>(queue, { pollingIntervalSeconds: 0.5 }, deliverEmails);
  await boss.work<Email>(failedQueue, { pollingIntervalSeconds: 0.5 }, async (jobs) => {
    for (const job of jobs) deadSubjects.push(job.data.subject);
  });

  const email = testEmail();
  await boss.send(queue, email);
  await eventually(() => deadSubjects.length === 1);
  expect(deadSubjects).toEqual([email.subject]);
  expect(sendSpy).toHaveBeenCalledTimes(2); // the first try and one retry

  await boss.offWork(queue);
  await boss.offWork(failedQueue);
  await boss.deleteQueue(queue);
  await boss.deleteQueue(failedQueue);
});
