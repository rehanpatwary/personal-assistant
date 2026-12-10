"""Lightweight workspace probe script."""
import platform
import sys

def main() -> None:
    print(f"Python {sys.version.split()[0]} on {platform.system()} {platform.release()}")

if __name__ == "__main__":
    main()
