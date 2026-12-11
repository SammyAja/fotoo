"""Mengubah bobot DnCNN (KAIR, dncnn_gray_blind.pth, format legacy) menjadi ONNX, tanpa memerlukan PyTorch.
Arsitektur: 20 konvolusi 3x3 (64 kanal) dengan ReLU, keluaran = input - noise yang diprediksi (residual).
Sumber bobot: https://github.com/cszn/KAIR (lisensi MIT)."""
import collections, pickle, struct, sys, urllib.request
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

URL = "https://github.com/cszn/KAIR/releases/download/v1.0/dncnn_gray_blind.pth"
OUT = Path(__file__).resolve().parent.parent / "models" / "dncnn_gray_blind.onnx"


def load_legacy_pth(data: bytes) -> dict:
    import io
    f = io.BytesIO(data)
    pickle.load(f); pickle.load(f); pickle.load(f)  # magic, versi protokol, info sistem

    class Stor:
        def __init__(self, key, numel): self.key, self.numel = key, numel

    class U(pickle.Unpickler):
        def find_class(self, mod, name):
            if name in ("_rebuild_tensor_v2", "_rebuild_tensor"):
                return lambda storage, off, size, stride, *a: (storage, off, tuple(size))
            if name == "OrderedDict": return collections.OrderedDict
            if name.endswith("Storage"): return type(name, (), {})
            return super().find_class(mod, name)
        def persistent_load(self, pid): return Stor(pid[2], pid[4])

    obj = U(f).load()
    keys = pickle.load(f)
    store = {}
    for k in keys:
        n = struct.unpack("<q", f.read(8))[0]
        store[k] = np.frombuffer(f.read(n * 4), dtype=np.float32)
    return {name: store[st.key][off:off + int(np.prod(size))].reshape(size).copy() for name, (st, off, size) in obj.items()}


def build(sd: dict) -> onnx.ModelProto:
    n_conv = len([k for k in sd if k.endswith(".weight")])
    nodes, inits, cur = [], [], "input"
    for i in range(n_conv):
        idx = i * 2
        inits += [numpy_helper.from_array(sd[f"model.{idx}.weight"], f"w{i}"), numpy_helper.from_array(sd[f"model.{idx}.bias"], f"b{i}")]
        out = f"c{i}"
        nodes.append(helper.make_node("Conv", [cur, f"w{i}", f"b{i}"], [out], pads=[1, 1, 1, 1], kernel_shape=[3, 3]))
        cur = out
        if i < n_conv - 1:
            nodes.append(helper.make_node("Relu", [cur], [f"r{i}"])); cur = f"r{i}"
    nodes.append(helper.make_node("Sub", ["input", cur], ["output"]))  # citra bersih = input - noise
    graph = helper.make_graph(
        nodes, "dncnn_gray_blind",
        [helper.make_tensor_value_info("input", TensorProto.FLOAT, [1, 1, "h", "w"])],
        [helper.make_tensor_value_info("output", TensorProto.FLOAT, [1, 1, "h", "w"])], inits)
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)])
    model.ir_version = 8
    onnx.checker.check_model(model)
    return model


if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else None
    data = Path(src).read_bytes() if src else urllib.request.urlopen(URL, timeout=60).read()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    onnx.save(build(load_legacy_pth(data)), OUT)
    print("Tersimpan:", OUT, f"({OUT.stat().st_size / 1e6:.1f} MB)")
