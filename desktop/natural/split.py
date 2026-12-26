"""Cuts Chatterbox's conditional_decoder.onnx into parts that are run one after the other.

Why: ONNX Runtime needs more than a minute to open that file, because planning the memory of 24,000 steps at once
is slow. In parts it opens in seconds, and the sound is the same. Only the list of steps is cut (a few MB, kept in
this folder); the numbers stay in the conditional_decoder.onnx_data that the program downloads.

    pip install onnx
    python split.py <folder with conditional_decoder.onnx> <folder for the parts> [number of parts]
"""
import json, sys, os
import onnx
from onnx import helper, shape_inference

src, out, count = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 12
model = onnx.load(os.path.join(src, 'conditional_decoder.onnx'), load_external_data=False)
g = model.graph
nodes, inits = list(g.node), {i.name: i for i in g.initializer}
kinds = {v.name: v.type.tensor_type.elem_type for v in [*shape_inference.infer_shapes(model).graph.value_info, *g.input, *g.output]}

def reads(n):
    """Everything a step uses, also from inside its If branches."""
    got = {i for i in n.input if i}
    for a in n.attribute:
        for sub in ([a.g] if a.type == onnx.AttributeProto.GRAPH else a.graphs):
            own = {i.name for i in sub.initializer} | {o for m in sub.node for o in m.output}
            for m in sub.node: got |= reads(m) - own
            got |= {o.name for o in sub.output} - own
    return got

uses = [reads(n) for n in nodes]
made = {o: i for i, n in enumerate(nodes) for o in n.output if o}
made.update({i.name: -1 for i in g.input})
final = [o.name for o in g.output]
last = {}
for i, u in enumerate(uses):
    for x in u: last[x] = i
for x in final: last[x] = len(nodes)

# How many results would have to be carried over a cut before step i. Cut where that is fewest, near even steps.
cross = [0] * (len(nodes) + 2)
for x, i in made.items():
    if last.get(x, -1) > i: cross[i + 1] += 1; cross[last[x] + 1] -= 1
for i in range(1, len(cross)): cross[i] += cross[i - 1]
size = len(nodes) / count
cuts = [0] + [min(range(int(k * size - size * .3), int(k * size + size * .3)), key=lambda i: cross[i]) for k in range(1, count)] + [len(nodes)]

os.makedirs(out, exist_ok=True)
plan = []
for k, (a, b) in enumerate(zip(cuts, cuts[1:])):
    need = set().union(*uses[a:b])
    ins = sorted(x for x in need if x in made and made[x] < a)
    outs = [x for x in made if a <= made[x] < b and last.get(x, -1) >= b]
    part = helper.make_graph(nodes[a:b], f'part{k}',
        [helper.make_tensor_value_info(x, kinds[x], None) for x in ins],
        [helper.make_tensor_value_info(x, kinds[x], None) for x in outs],
        [inits[x] for x in sorted(need) if x in inits])
    m = helper.make_model(part, opset_imports=model.opset_import, ir_version=model.ir_version, producer_name='voice-editor split.py')
    name = f'decoder-{k + 1:02}.onnx'
    onnx.save(m, os.path.join(out, name))
    plan.append(name)
    print(name, b - a, 'steps', len(ins), 'in', len(outs), 'out')
