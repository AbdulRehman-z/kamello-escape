import { GlobalRegistrator } from "@happy-dom/global-registrator";

// A browser-like document for React components. It must exist before React loads.
GlobalRegistrator.register({ url: "http://localhost:5173" });

const { afterEach } = await import("bun:test");
const { cleanup } = await import("@testing-library/react");
afterEach(cleanup);
