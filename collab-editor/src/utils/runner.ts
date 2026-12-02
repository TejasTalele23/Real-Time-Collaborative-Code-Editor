export function runJavaScriptSandboxed(code: string): Promise<string[]> {
  return new Promise((resolve) => {
    const workerScript = `
      const logs = [];
      const format = (args) => args.map(a => 
        typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a)
      ).join(' ');

      console.log = (...args) => logs.push(format(args));
      console.warn = (...args) => logs.push('[WARN] ' + format(args));
      console.error = (...args) => logs.push('[ERR] ' + format(args));

      self.onmessage = (e) => {
        try {
          const result = (0, eval)(e.data);
          if (result !== undefined) {
            logs.push('→ ' + (typeof result === 'object' ? JSON.stringify(result) : String(result)));
          }
          self.postMessage({ logs });
        } catch (err) {
          logs.push('❌ ' + err.toString());
          self.postMessage({ logs });
        }
      };
    `;

    const blob = new Blob([workerScript], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    const worker = new Worker(workerUrl);

    const timeout = setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
      resolve(['⏱️ Execution timed out (3000ms limit). Check for infinite loops.']);
    }, 3000);

    worker.onmessage = (e) => {
      clearTimeout(timeout);
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
      resolve(e.data.logs.length > 0 ? e.data.logs : ['(No console output)']);
    };

    worker.postMessage(code);
  });
}