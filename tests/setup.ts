import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";

if (typeof URL.createObjectURL !== "function") {
  URL.createObjectURL = () => "blob:http://localhost/mock-preview";
}
if (typeof URL.revokeObjectURL !== "function") {
  URL.revokeObjectURL = () => {};
}

if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}
