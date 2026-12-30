"""
Bootspel — Dev Server Launcher
Run this script to start/stop the Vite dev server and watch its output.
Requires Python 3.8+ (standard library only — no pip installs needed).
"""

import os
import sys
import queue
import subprocess
import threading
import webbrowser
import tkinter as tk
from tkinter import ttk, font
from datetime import datetime

PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))
DEV_URL = "http://localhost:5173"

# ── colour palette matches the game CSS ──────────────────────────────────────
BG        = "#02182b"   # --dark body
PANEL     = "#031e35"
BORDER    = "#219ebc"   # --accent2
ACCENT    = "#ffb703"   # --accent
FG        = "#d8eaf7"
FG_DIM    = "#7ba8c0"
RED       = "#ff4d4d"
YELLOW    = "#ffd166"
GREEN     = "#06d6a0"
CYAN      = "#56cfe1"

STATUS_STOPPED = ("#ff4d4d", "Stopped")
STATUS_STARTING = (YELLOW,  "Starting…")
STATUS_RUNNING  = (GREEN,   "Running")
STATUS_ERROR    = (RED,     "Error")

LOG_TAGS = {
    "error":   {"foreground": RED},
    "warn":    {"foreground": YELLOW},
    "ready":   {"foreground": GREEN,  "font_weight": "bold"},
    "vite":    {"foreground": CYAN},
    "info":    {"foreground": FG},
    "dim":     {"foreground": FG_DIM},
    "ts":      {"foreground": FG_DIM},
}


# ── classify a log line ───────────────────────────────────────────────────────
def classify(line: str) -> str:
    lo = line.lower()
    if any(w in lo for w in ("error", "err!", "✘", "failed", "cannot", "undefined")):
        return "error"
    if any(w in lo for w in ("warn", "warning", "⚠")):
        return "warn"
    if any(w in lo for w in ("ready in", "local:", "➜", "network:")):
        return "ready"
    if "vite" in lo:
        return "vite"
    return "info"


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("⚓ Bootspel — Dev Server")
        self.configure(bg=BG)
        self.minsize(820, 560)
        self.geometry("960x640")
        self.resizable(True, True)

        self._proc: subprocess.Popen | None = None
        self._reader_thread: threading.Thread | None = None
        self._log_queue: queue.Queue = queue.Queue()
        self._autoscroll = tk.BooleanVar(value=True)
        self._line_count = 0

        self._build_ui()
        self._set_status(*STATUS_STOPPED)
        self._poll_queue()

        self.protocol("WM_DELETE_WINDOW", self._on_close)

    # ── UI construction ───────────────────────────────────────────────────────

    def _build_ui(self):
        # title bar area
        header = tk.Frame(self, bg=BG, pady=10)
        header.pack(fill="x", padx=18)

        title_font = font.Font(family="Segoe UI", size=20, weight="bold")
        tk.Label(header, text="⚓  Bootspel", font=title_font,
                 bg=BG, fg=ACCENT).pack(side="left")
        tk.Label(header, text="Dev Server Launcher", bg=BG,
                 fg=FG_DIM, font=("Segoe UI", 11)).pack(side="left", padx=(10, 0), pady=4)

        # status row
        status_frame = tk.Frame(self, bg=PANEL, pady=10, padx=16)
        status_frame.pack(fill="x", padx=18, pady=(0, 8))
        status_frame.columnconfigure(2, weight=1)

        self._dot = tk.Label(status_frame, text="●", font=("Segoe UI", 18),
                             bg=PANEL, fg=RED)
        self._dot.grid(row=0, column=0, padx=(0, 8))

        self._status_lbl = tk.Label(status_frame, text="Stopped",
                                    font=("Segoe UI", 13, "bold"),
                                    bg=PANEL, fg=RED)
        self._status_lbl.grid(row=0, column=1, sticky="w")

        self._url_lbl = tk.Label(status_frame, text="",
                                 font=("Segoe UI", 11), bg=PANEL,
                                 fg=FG_DIM, cursor="hand2")
        self._url_lbl.grid(row=0, column=2, sticky="e")
        self._url_lbl.bind("<Button-1>", lambda _: self._open_browser())

        # control buttons
        btn_frame = tk.Frame(self, bg=BG, pady=4)
        btn_frame.pack(fill="x", padx=18, pady=(0, 6))

        btn_cfg = dict(font=("Segoe UI", 11, "bold"), relief="flat",
                       cursor="hand2", padx=18, pady=8, bd=0)

        self._start_btn = tk.Button(
            btn_frame, text="▶  Start Server", **btn_cfg,
            bg=GREEN, fg="#001a0e",
            activebackground="#04c48c", activeforeground="#001a0e",
            command=self._start)
        self._start_btn.pack(side="left", padx=(0, 8))

        self._stop_btn = tk.Button(
            btn_frame, text="■  Stop Server", **btn_cfg,
            bg="#2a0000", fg=RED, state="disabled",
            activebackground="#500000", activeforeground=RED,
            command=self._stop)
        self._stop_btn.pack(side="left", padx=(0, 8))

        self._browser_btn = tk.Button(
            btn_frame, text="🌐  Open in Browser", **btn_cfg,
            bg=PANEL, fg=CYAN,
            activebackground="#05283d", activeforeground=CYAN,
            state="disabled",
            command=self._open_browser)
        self._browser_btn.pack(side="left", padx=(0, 8))

        tk.Button(
            btn_frame, text="🗑  Clear Log", **btn_cfg,
            bg=PANEL, fg=FG_DIM,
            activebackground="#05283d", activeforeground=FG,
            command=self._clear_log
        ).pack(side="left")

        # auto-scroll toggle
        tk.Checkbutton(
            btn_frame, text="Auto-scroll", variable=self._autoscroll,
            bg=BG, fg=FG_DIM, selectcolor=PANEL,
            activebackground=BG, activeforeground=FG,
            font=("Segoe UI", 10)
        ).pack(side="right", padx=8)

        # log area
        log_frame = tk.Frame(self, bg=BORDER, padx=2, pady=2)
        log_frame.pack(fill="both", expand=True, padx=18, pady=(0, 14))

        inner = tk.Frame(log_frame, bg=PANEL)
        inner.pack(fill="both", expand=True)

        scrollbar = tk.Scrollbar(inner, bg=PANEL, troughcolor=BG,
                                 activebackground=BORDER)
        scrollbar.pack(side="right", fill="y")

        mono = font.Font(family="Consolas", size=10)
        self._log = tk.Text(
            inner,
            font=mono, bg=PANEL, fg=FG,
            insertbackground=ACCENT, selectbackground=BORDER,
            relief="flat", wrap="word", state="disabled",
            yscrollcommand=scrollbar.set, pady=8, padx=10,
            exportselection=True,
        )
        self._log.pack(fill="both", expand=True)
        scrollbar.config(command=self._log.yview)

        # configure text tags
        bold_mono = font.Font(family="Consolas", size=10, weight="bold")
        for tag, opts in LOG_TAGS.items():
            cfg = {"foreground": opts.get("foreground", FG)}
            if opts.get("font_weight") == "bold":
                cfg["font"] = bold_mono
            self._log.tag_configure(tag, **cfg)

        # status bar at bottom
        self._statusbar = tk.Label(
            self, text=f"Project: {PROJECT_DIR}",
            bg="#011221", fg=FG_DIM, font=("Segoe UI", 9),
            anchor="w", padx=10, pady=4)
        self._statusbar.pack(fill="x", side="bottom")

    # ── status helpers ────────────────────────────────────────────────────────

    def _set_status(self, colour: str, text: str):
        self._dot.config(fg=colour)
        self._status_lbl.config(fg=colour, text=text)

    def _set_running(self, running: bool):
        if running:
            self._set_status(*STATUS_RUNNING)
            self._start_btn.config(state="disabled")
            self._stop_btn.config(state="normal")
            self._browser_btn.config(state="normal")
            self._url_lbl.config(text=f"🔗 {DEV_URL}", fg=CYAN)
        else:
            self._set_status(*STATUS_STOPPED)
            self._start_btn.config(state="normal")
            self._stop_btn.config(state="disabled")
            self._browser_btn.config(state="disabled")
            self._url_lbl.config(text="")

    # ── log helpers ───────────────────────────────────────────────────────────

    def _append(self, text: str, tag: str = "info"):
        self._log.config(state="normal")
        ts = datetime.now().strftime("%H:%M:%S")
        self._log.insert("end", f"[{ts}] ", "ts")
        self._log.insert("end", text + "\n", tag)
        self._log.config(state="disabled")
        self._line_count += 1
        if self._autoscroll.get():
            self._log.see("end")
        self._statusbar.config(text=f"Lines: {self._line_count}  │  Project: {PROJECT_DIR}")

    def _clear_log(self):
        self._log.config(state="normal")
        self._log.delete("1.0", "end")
        self._log.config(state="disabled")
        self._line_count = 0

    # ── process management ────────────────────────────────────────────────────

    def _start(self):
        if self._proc and self._proc.poll() is None:
            return
        self._set_status(*STATUS_STARTING)
        self._start_btn.config(state="disabled")
        self._append("Starting dev server…", "dim")

        # Build the npm command.  On Windows npm is a .cmd script.
        npm = "npm.cmd" if sys.platform == "win32" else "npm"
        try:
            self._proc = subprocess.Popen(
                [npm, "run", "dev"],
                cwd=PROJECT_DIR,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
                encoding="utf-8",
                errors="replace",
                creationflags=(subprocess.CREATE_NO_WINDOW
                               if sys.platform == "win32" else 0),
            )
        except FileNotFoundError:
            self._append("ERROR: npm not found — make sure Node.js is installed "
                         "and on PATH.", "error")
            self._set_running(False)
            return

        self._reader_thread = threading.Thread(
            target=self._read_output, daemon=True)
        self._reader_thread.start()

    def _stop(self):
        if not self._proc:
            return
        self._append("Stopping server…", "dim")
        self._set_status(YELLOW, "Stopping…")
        try:
            # On Windows, terminate the whole process group so child
            # processes (esbuild etc.) are cleaned up too.
            if sys.platform == "win32":
                subprocess.call(
                    ["taskkill", "/F", "/T", "/PID", str(self._proc.pid)],
                    creationflags=subprocess.CREATE_NO_WINDOW,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
            else:
                import signal, os
                os.killpg(os.getpgid(self._proc.pid), signal.SIGTERM)
        except Exception as e:
            self._append(f"Warning while stopping: {e}", "warn")
        self._proc = None
        self._set_running(False)
        self._append("Server stopped.", "dim")

    def _read_output(self):
        """Background thread: read lines from the process and enqueue them."""
        proc = self._proc
        server_ready = False
        try:
            for raw in proc.stdout:
                line = raw.rstrip()
                if not line:
                    continue
                tag = classify(line)
                self._log_queue.put(("line", line, tag))
                # Detect when Vite says it's ready
                if not server_ready and ("local:" in line.lower() or
                                         "ready in" in line.lower()):
                    server_ready = True
                    self._log_queue.put(("ready",))
        except Exception as e:
            self._log_queue.put(("line", f"[reader error] {e}", "error"))
        finally:
            rc = proc.wait()
            self._log_queue.put(("done", rc))

    # ── queue polling (runs on main thread) ──────────────────────────────────

    def _poll_queue(self):
        try:
            while True:
                msg = self._log_queue.get_nowait()
                kind = msg[0]
                if kind == "line":
                    _, text, tag = msg
                    self._append(text, tag)
                elif kind == "ready":
                    self._set_running(True)
                elif kind == "done":
                    rc = msg[1]
                    if rc == 0:
                        self._append("Process exited cleanly (code 0).", "dim")
                    else:
                        self._append(f"Process exited with code {rc}.", "error")
                        self._set_status(*STATUS_ERROR)
                    self._set_running(False)
        except queue.Empty:
            pass
        self.after(80, self._poll_queue)

    # ── browser ───────────────────────────────────────────────────────────────

    def _open_browser(self):
        webbrowser.open(DEV_URL)
        self._append(f"Opened {DEV_URL} in browser.", "dim")

    # ── close ─────────────────────────────────────────────────────────────────

    def _on_close(self):
        if self._proc and self._proc.poll() is None:
            self._stop()
        self.destroy()


if __name__ == "__main__":
    app = App()
    app.mainloop()
