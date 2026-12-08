//! Background scripts: files that run without the editor. A background script keeps running when
//! the editor page is closed, is started again when it fails, and, with "start with the camera"
//! on, when the app starts (after a reboot or an update).
//!
//! The list is kept in the app's data folder beside the user's files. One thread looks after the
//! scripts once a second: it starts what should run and is not running, with a growing pause
//! after failures so a script that fails at once cannot spin.

use crate::files::Files;
use crate::run::{Run, Runner, Started};
use std::io::Write;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Most background scripts at a time. A small one holds under 2 MB of the memory all runs share
/// (`run::MEMORY_POOL`); each may grow to 32 MB like any run, as long as the pool has room.
pub const MAX: usize = 10;
/// A script that ran this long before failing starts again at once; the pause grows only for
/// scripts that keep failing quickly.
const SETTLED: Duration = Duration::from_secs(60);
/// How long a script that is neither running nor set to start with the camera stays in the list
/// to say why it stopped.
const NOTE_KEPT: Duration = Duration::from_secs(600);

struct Entry {
    file: String,
    /// Start with the camera.
    autostart: bool,
    /// Should run now.
    wanted: bool,
    /// Stop was pressed and the run has not ended yet.
    stopping: bool,
    /// The run started for it most recently.
    run: Option<Arc<Run>>,
    started: Option<Instant>,
    /// Failures in a row that came quickly.
    failures: u32,
    /// When the next start is due after a failure.
    retry: Option<Instant>,
    /// Why it is not running, when that is worth saying, and since when.
    note: String,
    noted: Option<Instant>,
    /// The end of `run` has been dealt with. The run itself stays, so its output can still be read.
    ended: bool,
}

impl Entry {
    fn new(file: &str, autostart: bool) -> Entry {
        Entry { file: file.to_string(), autostart, wanted: autostart, stopping: false, run: None, started: None, failures: 0, retry: None, note: String::new(), noted: None, ended: false }
    }

    fn say(&mut self, note: &str) {
        self.note = note.to_string();
        self.noted = if note.is_empty() { None } else { Some(Instant::now()) };
    }

    fn running(&self) -> bool {
        self.run.as_ref().is_some_and(|r| !r.done())
    }
}

pub struct Background {
    entries: Mutex<Vec<Entry>>,
    /// Where the list is kept.
    path: String,
    runner: Arc<Runner>,
    files: Arc<Files>,
    /// Gives the script files of a run (the user's and the shipped libraries).
    sources: fn(&Files) -> Vec<(String, String)>,
}

/// What the editor shows of one background script.
pub struct Status {
    pub file: String,
    pub autostart: bool,
    /// "running", "starting", "waiting" (will start again after a failure), "stopped".
    pub state: &'static str,
    pub run: Option<u64>,
    pub failures: u32,
    /// Seconds until the next start, while waiting.
    pub retry_in: Option<u64>,
    pub note: String,
}

impl Background {
    /// Reads the list and starts the thread that looks after the scripts.
    pub fn start(path: String, runner: Arc<Runner>, files: Arc<Files>, sources: fn(&Files) -> Vec<(String, String)>) -> Arc<Background> {
        let mut entries: Vec<Entry> = Vec::new();
        // One line per script that starts with the camera: "1", a tab, the file.
        for line in std::fs::read_to_string(&path).unwrap_or_default().lines() {
            if let Some(("1", file)) = line.split_once('\t') {
                if entries.len() < MAX && !entries.iter().any(|e| e.file == file) {
                    entries.push(Entry::new(file, true));
                }
            }
        }
        let background = Arc::new(Background { entries: Mutex::new(entries), path, runner, files, sources });
        let looked_after = background.clone();
        let _ = std::thread::Builder::new().name("background".into()).spawn(move || loop {
            looked_after.look_after();
            std::thread::sleep(Duration::from_secs(1));
        });
        background
    }

    /// Only scripts that start with the camera are remembered across a restart of the app. The
    /// list is written beside the old one, forced to the disk and moved over it, so a power cut
    /// leaves the old or the new list.
    fn save(&self, entries: &[Entry]) {
        let text: String = entries.iter().filter(|e| e.autostart).map(|e| format!("1\t{}\n", e.file)).collect();
        let temp = format!("{}.part~", self.path);
        let written = std::fs::File::create(&temp).and_then(|mut f| f.write_all(text.as_bytes()).and_then(|_| f.sync_all())).and_then(|_| std::fs::rename(&temp, &self.path));
        if let Err(e) = written {
            eprintln!("background: cannot save the list: {e}");
        }
    }

    fn look_after(&self) {
        let mut entries = self.entries.lock().unwrap();
        for entry in entries.iter_mut() {
            if entry.running() {
                continue;
            }
            // The run has ended. How it ended decides what comes next.
            if let Some(run) = entry.run.clone().filter(|_| !entry.ended) {
                entry.ended = true;
                let lasted = entry.started.map(|s| s.elapsed()).unwrap_or_default();
                match run.result() {
                    // The script came to its end by itself: it is done, not broken.
                    "finished" => {
                        entry.wanted = false;
                        entry.say("The script ended by itself");
                    }
                    // Stopped by Stop. A Start that came while it was still ending counts: `wanted` is on again.
                    "stopped" => entry.stopping = false,
                    result => {
                        entry.failures = if lasted >= SETTLED { 1 } else { entry.failures + 1 };
                        // 5 s, 10 s, 20 s ... up to 5 minutes.
                        let pause = Duration::from_secs((5u64 << (entry.failures - 1).min(6)).min(300));
                        entry.retry = Some(Instant::now() + pause);
                        let note = match result {
                            "memory-limit" => format!("It reached the memory limit ({} MB for one script, {} MB for all scripts together)", crate::run::MEMORY_LIMIT >> 20, crate::run::MEMORY_POOL >> 20),
                            _ => run.failure().unwrap_or_else(|| "It ended with an error".into()),
                        };
                        entry.say(&note);
                        eprintln!("background: {} failed ({}), next start in {} s", entry.file, entry.note, pause.as_secs());
                    }
                }
            }
            if !entry.wanted || entry.retry.is_some_and(|at| Instant::now() < at) {
                continue;
            }
            // Full: tried again next second, without reading every script file for nothing.
            if self.runner.background_count() >= MAX {
                continue;
            }
            entry.retry = None;
            let sources = (self.sources)(&self.files);
            if !sources.iter().any(|(path, _)| *path == entry.file) {
                entry.wanted = false;
                entry.say("The file is gone");
                continue;
            }
            match self.runner.start(entry.file.clone(), sources, true) {
                Started::Run(run) => {
                    // The run this one replaces is let go by the runner itself.
                    entry.run = Some(run);
                    entry.ended = false;
                    entry.stopping = false;
                    entry.started = Some(Instant::now());
                    if entry.failures == 0 {
                        entry.say("");
                    }
                }
                // Too many at once, or no thread: tried again next second, quietly.
                Started::Busy | Started::Failed => {}
            }
        }
        // A script that neither runs nor starts with the camera stays for a while to say why it
        // stopped, then goes, and its last output with it.
        let runner = &self.runner;
        entries.retain(|e| {
            let keep = e.wanted || e.autostart || e.running() || e.noted.is_some_and(|at| at.elapsed() < NOTE_KEPT);
            if !keep {
                if let Some(run) = &e.run {
                    runner.discard(run.id);
                }
            }
            keep
        });
        // A run whose file was renamed or deleted while it ran has no entry any more: once it has
        // ended, nothing else would let it go.
        let kept: Vec<u64> = entries.iter().filter_map(|e| e.run.as_ref().map(|r| r.id)).collect();
        self.runner.keep_background(&kept);
    }

    fn entry<'a>(entries: &'a mut Vec<Entry>, file: &str) -> &'a mut Entry {
        if let Some(i) = entries.iter().position(|e| e.file == file) {
            return &mut entries[i];
        }
        let mut entry = Entry::new(file, false);
        entry.wanted = false;
        entries.push(entry);
        entries.last_mut().unwrap()
    }

    /// Starts a file in the background (the thread picks it up within a second). Background means
    /// always: it also starts with the camera from now on, until it is stopped.
    pub fn run(&self, file: &str) -> Result<(), String> {
        let mut entries = self.entries.lock().unwrap();
        let active = entries.iter().filter(|e| (e.wanted || e.running() || e.autostart) && e.file != file).count();
        if active >= MAX {
            return Err(format!("{MAX} scripts run in the background already; stop one first"));
        }
        let entry = Self::entry(&mut entries, file);
        entry.wanted = true;
        entry.autostart = true;
        entry.failures = 0;
        entry.retry = None;
        entry.say("");
        self.save(&entries);
        Ok(())
    }

    /// Stops a background script. It stays stopped, also after a restart of the camera, until it
    /// is started again.
    pub fn stop(&self, file: &str) {
        let mut entries = self.entries.lock().unwrap();
        if let Some(entry) = entries.iter_mut().find(|e| e.file == file) {
            entry.wanted = false;
            entry.autostart = false;
            entry.retry = None;
            entry.say("");
            if entry.running() {
                entry.stopping = true;
                if let Some(run) = &entry.run {
                    run.stop();
                }
            }
        }
        self.save(&entries);
    }

    /// Switches "start with the camera" for a file. At most `MAX` files can have it on.
    pub fn autostart(&self, file: &str, on: bool) -> Result<(), String> {
        let mut entries = self.entries.lock().unwrap();
        if on && entries.iter().filter(|e| e.autostart && e.file != file).count() >= MAX {
            return Err(format!("{MAX} scripts start with the camera already; switch one off first"));
        }
        if !on && !entries.iter().any(|e| e.file == file) {
            return Ok(());
        }
        Self::entry(&mut entries, file).autostart = on;
        self.save(&entries);
        Ok(())
    }

    /// A file was renamed or deleted: its background script goes with it.
    pub fn forget(&self, file: &str) {
        let mut entries = self.entries.lock().unwrap();
        let folder = format!("{file}/");
        let before = entries.len();
        let runner = &self.runner;
        entries.retain(|e| {
            let gone = e.file == file || e.file.starts_with(&folder);
            if gone {
                if let Some(run) = &e.run {
                    run.stop();
                    // Let go now if it has ended; a run that is still ending is replaced or
                    // dropped by the runner when the next one of its kind starts.
                    runner.discard(run.id);
                }
            }
            !gone
        });
        if entries.len() != before {
            self.save(&entries);
        }
    }

    pub fn list(&self) -> Vec<Status> {
        let entries = self.entries.lock().unwrap();
        entries
            .iter()
            .map(|e| Status {
                file: e.file.clone(),
                autostart: e.autostart,
                state: if e.running() && !e.stopping {
                    "running"
                } else if e.wanted && e.retry.is_some() {
                    "waiting"
                } else if e.wanted {
                    "starting"
                } else {
                    "stopped"
                },
                // The last run stays readable after it ended, until the next one starts.
                run: e.run.as_ref().map(|r| r.id),
                failures: e.failures,
                retry_in: e.retry.map(|at| at.saturating_duration_since(Instant::now()).as_secs()),
                note: e.note.clone(),
            })
            .collect()
    }
}
