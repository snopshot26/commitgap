import {createReader as dequeue} from '../../examples/dequeue.mjs';

export async function createReader(config) {
  const reader = await dequeue(config);
  return {
    async poll() {
      await reader.poll();
      return []; // The consumer removed messages but failed to hand them off.
    }
  };
}
