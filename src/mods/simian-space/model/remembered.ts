/**
 * `make`, worked out once for each object and kept as long as the object is. Only for an object
 * that never changes once it is made, such as an agent or the index of one snapshot.
 */
export function remembered<Of extends object, Value>(make: (of: Of) => Value): (of: Of) => Value {
  const known = new WeakMap<Of, Value>();
  return (of) => {
    if (!known.has(of)) known.set(of, make(of));
    return known.get(of) as Value;
  };
}
