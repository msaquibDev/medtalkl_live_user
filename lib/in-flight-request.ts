export function deduplicateInFlightRequest<T>(
  requests: Map<string, Promise<T>>,
  key: string,
  create: () => Promise<T>,
) {
  const existing = requests.get(key);
  if (existing) return existing;

  const request = Promise.resolve().then(create);
  requests.set(key, request);
  void request.then(
    () => {
      if (requests.get(key) === request) requests.delete(key);
    },
    () => {
      if (requests.get(key) === request) requests.delete(key);
    },
  );
  return request;
}
