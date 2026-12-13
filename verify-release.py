"""Compare a Git release ZIP with HEAD without extracting any entries."""
import hashlib
import pathlib
import stat
import subprocess
import sys
import zipfile


def verify(path):
    tree = subprocess.check_output(["git", "ls-tree", "-rz", "HEAD"])
    expected = {}
    for row in tree.split(b"\0"):
        if not row:
            continue
        fields, name = row.split(b"\t", 1)
        mode, kind, oid = fields.split()
        if mode not in (b"100644", b"100755") or kind != b"blob":
            raise ValueError("Unsupported entry in source tree")
        expected["SongJian/" + name.decode()] = oid.decode()
    directories = {str(p) + "/" for f in expected for p in pathlib.PurePosixPath(f).parents}
    seen = set()
    with zipfile.ZipFile(path) as archive:
        for item in archive.infolist():
            name = item.filename
            if (name.casefold() in seen or name != item.orig_filename or
                    stat.S_ISLNK(item.external_attr >> 16)):
                raise ValueError("Duplicate or unsafe entry")
            seen.add(name.casefold())
            if item.is_dir() and name in directories and not item.file_size:
                continue
            if name not in expected or item.file_size > 100_000_000:
                raise ValueError("Unexpected file or size")
            data = archive.read(item)
            blob = b"blob %d\0" % len(data) + data
            if hashlib.sha1(blob).hexdigest() != expected[name]:
                raise ValueError("Content mismatch: " + name)
        if expected.keys() - set(archive.namelist()):
            raise ValueError("Missing source files")
    print(len(expected), "files match HEAD")
    print(hashlib.sha256(path.read_bytes()).hexdigest(), " ", path.name, sep="")


if __name__ == "__main__":
    verify(pathlib.Path(sys.argv[1]))
