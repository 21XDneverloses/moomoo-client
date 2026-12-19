#!/usr/bin/env python3
"""Draws the whole built-in "MooMoo Client" texture pack into src/packs/MooMoo Client.
Run: python3 scripts/clientpack/build.py   (needs Pillow)"""
import os, shutil, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import world, weapons, hats, animals

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'packs', 'MooMoo Client')
if __name__ == '__main__':
    out = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else OUT)
    if os.path.isdir(out): shutil.rmtree(out)
    os.makedirs(out)
    for m in (world, weapons, hats, animals): m.build(out)
    n = sum(len(f) for _, _, f in os.walk(out))
    print('wrote', n, 'textures to', out)
