"""スキャンモデルを軽量化して GLB にまとめる。

使い方: blender -b --factory-startup --python models.py -- <取得した素材のディレクトリ> <出力先 public/>
"""
import sys

import bpy

RAW, OUT = sys.argv[-2:]
SETS = {
    "rocks": {"boulder_01": 6500, "namaqualand_boulder_02": 7500},
    "driftwood": {"dead_tree_trunk_02": 6500, "dry_branches_medium_01": 1300},
    "lambis": {"lambis_shell": 6000},
    "stones": {"namaqualand_stones_01": 260},
}
for out, models in SETS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, target in models.items():
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=f"{RAW}/mdl/{name}/{name}.gltf")
        for o in set(bpy.data.objects) - before:
            if o.type != "MESH":
                continue
            bpy.context.view_layer.objects.active = o
            w = o.modifiers.new("w", "WELD")
            w.merge_threshold = 1e-4
            bpy.ops.object.modifier_apply(modifier="w")
            m = o.modifiers.new("d", "DECIMATE")
            m.ratio = min(1, target / len(o.data.polygons))
            bpy.ops.object.modifier_apply(modifier="d")
            o.location = (0, 0, 0)
            print("OUT", out, o.name, len(o.data.polygons))
    for im in bpy.data.images:  # 読み込んだままの JPEG は再圧縮されないので、縮小して書き直させる
        n = {"rocks": 1024, "driftwood": 768, "lambis": 768, "stones": 384}[out] if "arm" not in im.name else 256
        im.scale(n, n)
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/{out}.glb", export_format="GLB", export_image_format="JPEG", export_jpeg_quality=82, export_animations=False)
