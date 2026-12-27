import {fork} from 'node:child_process';
import {once} from 'node:events';

export async function openWorker(init,signal) {
  signal?.throwIfAborted();
  const child = fork(new URL('./child.mjs', import.meta.url), [], {
    execArgv:[], stdio:['ignore','ignore','inherit','ipc']
  });
  // Serialize all calls. A response is a barrier, never a timing assumption.
  function request(payload) {
    return new Promise((resolve,reject) => {
      signal?.throwIfAborted();
      const abort = () => fail(signal.reason);
      signal?.addEventListener("abort",abort,{once:true});
      const timer = setTimeout(() => fail(Error('Reader did not respond in 15 seconds')),15000);
      function cleanup() {
        clearTimeout(timer);
        signal?.removeEventListener("abort",abort);
        child.off('error',fail);
        child.off('exit',exited);
        child.off('message',receive);
      }
      function fail(error) { cleanup(); reject(error); }
      function exited() { fail(Error('Reader exited before responding')); }
      function receive(message) {
        cleanup();
        if (message.error) reject(Error(message.error));
        else resolve(message);
      }
      child.once('error',fail);
      child.once('exit',exited);
      child.once('message',receive);
      if (!child.connected) return exited();
      child.send(payload, err => { if (err) fail(err); });
    });
  }
  async function stop() {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child,'exit');
    child.kill('SIGKILL');
    await exited;
  }
  try {
    await request({init});
    return {stop, async poll() {return (await request({poll:true})).ids;}};
  } catch (err) {
    await stop();
    throw err;
  }
}
