// Occupancy to I/O module: reads how many objects AXIS Object Analytics sees in an area and sets two outputs
// of an Axis I/O module (P8221 - Works also on newer devices) with its port.cgi. Nobody: 1 0. One: 0 1. More than one: 1 1. Runs until you press Stop.
// It calls the I/O module in your network (http or https), with the user name and the password you give it.
// A small widget in the video shows the state, the count, the two outputs and whether the module answers.
import { inputs } from "std/inputs";
import { occupancy } from "std/aoa";
import { corner, frame, disc, COLORS } from "std/draw";

// The inputs: change them in the Inputs panel of the editor, not here.
const settings = inputs({
  scenario: { type: "text", label: "Scenario", default: "Scenario 1", required: true, help: "Name or id of an 'Occupancy in area' scenario in AXIS Object Analytics." },
  count: { type: "select", label: "Count", default: "human", options: [{ value: "human", label: "People" }, { value: "total", label: "All objects" }] },
  every: { type: "float", label: "Check every", default: 1, min: 0.5, max: 60, unit: "s" },
  checkModule: { type: "int", label: "Check the module every", default: 5, min: 2, max: 600, unit: "s", help: "Reads the outputs back from the module. When they are wrong (the module restarted) or it does not answer, the state is sent again." },
  host: { type: "text", label: "Address", default: "192.168.0.100", required: true, group: "I/O module", help: "Address of the module, with a port if it is not the usual one." },
  user: { type: "text", label: "User", default: "root", required: true, group: "I/O module" },
  password: { type: "password", label: "Password", required: true, group: "I/O module" },
  https: { type: "bool", label: "Use https", default: false, group: "I/O module", help: "The module's own certificate is accepted without a check." },
  port1: { type: "int", label: "First output", default: 1, min: 1, max: 64, group: "I/O module", help: "Port number as port.cgi counts it: 1 is the port labelled 1. It must be configured as an output." },
  port2: { type: "int", label: "Second output", default: 2, min: 1, max: 64, group: "I/O module" },
  widget: { type: "bool", label: "Show the widget", default: true, group: "Widget", help: "Off: only the outputs, nothing is drawn into the video." },
  position: { type: "corner", label: "Position", default: "top right", group: "Widget" },
  streamWidth: { type: "int", label: "Stream width", default: 1920, min: 320, max: 7680, unit: "px", group: "Widget", help: "The stream you watch: the widget is drawn in its pixels." },
  streamHeight: { type: "int", label: "Stream height", default: 1080, min: 240, max: 4320, unit: "px", group: "Widget" },
});

// What is sent in which state:
//
//   state    count   output 1   output 2
//   EMPTY      0        1          0
//   ONE        1        0          1
//   MANY      >1        1          1
const STATES = {
  EMPTY: { output1: true, output2: false },
  ONE: { output1: false, output2: true },
  MANY: { output1: true, output2: true },
};

/** The state for a count. */
function stateFor(count) {
  if (count === 0) return "EMPTY";
  if (count === 1) return "ONE";
  return "MANY";
}

/** How many objects are in the area now, or null when Object Analytics gave no reading. */
function readCount() {
  const [now, err] = occupancy(settings.scenario);
  if (err) {
    log.warn("No reading from Object Analytics: " + err.message);
    return null;
  }
  return settings.count === "total" ? now.total : now.human;
}

// ─── The I/O module (port.cgi) ───────────────────────────────

const base = (settings.https ? "https://" : "http://") + settings.host + "/axis-cgi/io/port.cgi?";

/**
 * One request to port.cgi of the module.
 * @param {string} query For example "action=1%3A%2F" or "checkactive=1,2".
 * @returns {[string, null] | [null, string]} The body of the answer, or why it failed.
 */
function portCgi(query) {
  const [res, err] = http.request({
    url: base + query,
    auth: { user: settings.user, password: settings.password },
    insecure: settings.https,
    timeoutMs: 5000,
  });
  if (err) return [null, err.message];
  if (res.status !== 200) return [null, "the module answered " + res.status + (res.status === 401 ? " (user or password wrong)" : "")];
  if (/error/i.test(res.body)) return [null, "the module answered: " + res.body.trim()];
  return [res.body, null];
}

/** Sets one output: "<n>:/" makes it active, "<n>:\" inactive. Returns why it failed, or null. */
function setOutput(port, on) {
  return portCgi("action=" + port + (on ? "%3A%2F" : "%3A%5C"))[1];
}

/**
 * Reads both outputs back from the module. The answer looks like "port1=active port2=inactive".
 * @returns {[{ output1: boolean, output2: boolean }, null] | [null, string]}
 */
function readOutputs() {
  const [body, problem] = portCgi("checkactive=" + settings.port1 + "," + settings.port2);
  if (body === null) return [null, problem || "no answer"];
  const active = (port) => new RegExp("port" + port + "\\s*=\\s*active", "i").test(body);
  const known = (port) => new RegExp("port" + port + "\\s*=", "i").test(body);
  if (!known(settings.port1) || !known(settings.port2)) return [null, "unexpected answer: " + body.trim()];
  return [{ output1: active(settings.port1), output2: active(settings.port2) }, null];
}

/** Writes both outputs of a state to the module. Returns true when both were set. */
function send(state) {
  const { output1, output2 } = STATES[state];
  const problem = setOutput(settings.port1, output1) || setOutput(settings.port2, output2);
  if (problem) {
    log.warn("State " + state + " not sent: " + problem);
    return false;
  }
  log.info("State " + state + " sent: outputs " + (output1 ? 1 : 0) + " " + (output2 ? 1 : 0));
  return true;
}

// Whether the module answered the last check, so "not reachable" is logged once and not every round.
let moduleReachable = true;

/**
 * Checks that the module still shows the state. Returns false when it does not (it restarted, or
 * someone switched an output) or does not answer, so the state is sent again.
 */
function moduleShows(state) {
  const [outputs, problem] = readOutputs();
  if (outputs === null) {
    if (moduleReachable) log.warn("I/O module not reachable: " + problem);
    moduleReachable = false;
    return false;
  }
  if (!moduleReachable) log.info("I/O module is back");
  moduleReachable = true;
  const want = STATES[state];
  if (outputs.output1 === want.output1 && outputs.output2 === want.output2) return true;
  log.warn("The module shows outputs " + (outputs.output1 ? 1 : 0) + " " + (outputs.output2 ? 1 : 0) + " instead of state " + state + ": sending again");
  return false;
}

// ─── The widget ──────────────────────────────────────────────

const W = 340;
const H = 116;
const STATE_COLOR = { EMPTY: COLORS.good, ONE: COLORS.accent, MANY: COLORS.bad };

let panel = 0;
if (settings.widget) {
  const [added, addErr] = overlay.add(...corner(settings, W, H), W, H);
  if (addErr) throw new Error(addErr.message);
  panel = added;
}

// What the widget shows now, so it is redrawn only when something changed.
let shownKey = "";

/** One output as a dot: filled green when active, hollow when not, grey when not known. */
function outputDot(x, label, on) {
  disc(panel, x, 82, 9, on === null ? COLORS.outline : on ? COLORS.good : COLORS.outline);
  if (on !== true) disc(panel, x, 82, 6, "#1c1c1e");
  overlay.text(panel, x + 16, 71, label, 18, COLORS.text);
}

/**
 * Draws the widget.
 * @param {number | null} count The count, null when Object Analytics gave no reading.
 * @param {string | null} state The state of the count.
 */
function draw(count, state) {
  if (!settings.widget) return;
  const sent = state !== null && current === state;
  const module = !moduleReachable ? "offline" : state !== null && !sent ? "not sent" : "ok";
  const key = [count, state, current, module].join("|");
  if (key === shownKey) return;
  shownKey = key;

  const color = state ? STATE_COLOR[state] : COLORS.quiet;
  overlay.clear(panel);
  frame(panel, W, H, color);
  overlay.text(panel, 24, 14, "OCCUPANCY", 16, COLORS.quiet);
  overlay.text(panel, 196, 14, "MODULE " + module.toUpperCase(), 16, module === "ok" ? COLORS.quiet : COLORS.bad);

  // The state, large, with its colour as a dot.
  disc(panel, 40, 72, 12, color);
  overlay.text(panel, 64, 46, state ?? "NO DATA", 40, COLORS.text);
  overlay.text(panel, 64, 94, count === null ? "no reading" : count + (settings.count === "total" ? " objects" : count === 1 ? " person" : " people"), 14, COLORS.quiet);

  // The two outputs as the module has them (grey while not known).
  const outs = current ? STATES[current] : null;
  overlay.text(panel, 222, 44, "OUTPUTS", 14, COLORS.quiet);
  outputDot(230, String(settings.port1), outs ? outs.output1 : null);
  outputDot(282, String(settings.port2), outs ? outs.output2 : null);
  const err = overlay.show(panel);
  if (err) log.warn("Widget not shown: " + err.message);
}

// ─── The loop ────────────────────────────────────────────────

// The state the module has now. null: not known, so it is sent (again) at the next round.
let current = null;
let lastCheck = 0;

while (true) {
  const count = readCount();
  if (count !== null) {
    const state = stateFor(count);

    // 1. The count changed to another state, or the module lost it: send it.
    if (state !== current) {
      log.info(count + " in the area, state " + state);
      current = send(state) ? state : null;
      lastCheck = Date.now();
    }

    // 2. Every few seconds: does the module still show it? If not, it is sent again next round.
    if (current !== null && Date.now() - lastCheck >= settings.checkModule * 1000) {
      lastCheck = Date.now();
      if (!moduleShows(current)) current = null;
    }
  }
  draw(count, count === null ? null : stateFor(count));
  sleep(settings.every * 1000);
}
