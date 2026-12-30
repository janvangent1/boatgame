"""
Bootspel — standalone launcher.
Serves the pre-built game (dist/) on localhost and opens it in the browser.
Pure standard library — this is what PyInstaller bundles into the single .exe.
"""

import os
import sys
import socket
import threading
import webbrowser
import http.server
import socketserver

APP_TITLE = "Bootspel"


def resource_dir() -> str:
    """Folder holding dist/, whether run as a script or as a frozen PyInstaller exe."""
    if getattr(sys, "frozen", False):
        return sys._MEIPASS  # type: ignore[attr-defined]
    return os.path.dirname(os.path.abspath(__file__))


def find_free_port(preferred: int = 8731) -> int:
    for port in [preferred, *range(8732, 8780)]:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    return 0  # let OS pick


def main() -> None:
    dist_dir = os.path.join(resource_dir(), "dist")
    if not os.path.isdir(dist_dir):
        input(f"ERROR: build folder not found at:\n  {dist_dir}\n"
              f"Press Enter to exit.")
        sys.exit(1)

    port = find_free_port()
    handler = lambda *args, **kwargs: http.server.SimpleHTTPRequestHandler(
        *args, directory=dist_dir, **kwargs
    )

    httpd = socketserver.TCPServer(("127.0.0.1", port), handler)
    url = f"http://127.0.0.1:{port}/"

    print(f"{APP_TITLE} — serving {dist_dir}")
    print(f"Open {url} if your browser did not launch automatically.")
    print("Close this window to stop the game server.")

    threading.Thread(target=lambda: webbrowser.open(url), daemon=True).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
