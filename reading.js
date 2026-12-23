// A scan belongs to a page in this session. Each spoken request only subscribes
// to it. Cancelling the request must not abort or duplicate the shared read.
export function readingQueue(read, session) {
  const jobs = new Map(),
    pending = [];
  let running = 0;
  const drain = () => {
    while (running < 2 && pending.length && !session.aborted) {
      const job = pending.shift();
      running++;
      Promise.resolve()
        .then(() => !session.aborted && read(job.page))
        .catch(() => false)
        .finally(() => {
          running--;
          jobs.delete(job.page);
          job.resolve();
          drain();
        });
    }
  };
  session.addEventListener(
    "abort",
    () => {
      for (const job of jobs.values()) job.resolve();
      jobs.clear();
      pending.length = 0;
    },
    { once: true },
  );
  return (page, priority = false) => {
    if (session.aborted || page.scanned) return Promise.resolve();
    let job = jobs.get(page);
    if (!job) {
      job = { page };
      job.done = new Promise((resolve) => (job.resolve = resolve));
      jobs.set(page, job);
      pending.push(job);
    }
    const index = pending.indexOf(job);
    if (priority && index > 0) pending.unshift(...pending.splice(index, 1));
    drain();
    return job.done;
  };
}

export function until(promise, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve(promise)
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}
