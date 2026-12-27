export function createReader() {
  return {async poll() {
    console.error('poll started');
    await new Promise(() => {});
  }};
}
