"""Probe 024: the map of meaning. Vectors of the big model (USER-bge-m3, 1024 numbers) of a sample of knowledge
are brought down to three coordinates by UMAP; the result is measured and written for the sky page.

Usage: python -I make_map.py <sample_big.tsv> <out dir>
  sample_big.tsv  id, author (1 if the knowledge is in the author's layer), large area code, title, vector as [..]
Writes into <out dir>: map.bin (float32 x, y, z per point), map.json (ids, areas, titles, author flags, metrics).
Packages numpy and umap-learn (allowed by the author, section 107). One-off code.
"""
import json
import sys
import time

import numpy as np
import umap
from sklearn.manifold import trustworthiness
from sklearn.neighbors import NearestNeighbors

src, out = sys.argv[1], sys.argv[2]
ids, author, area, title, vecs = [], [], [], [], []
t = time.time()
with open(src, encoding='utf-8') as f:
    for line in f:
        f5 = line.rstrip('\n').split('\t')
        if len(f5) != 5:  # psql prints the result of setseed() before the COPY
            continue
        a, b, c, d, v = f5
        ids.append(int(a)); author.append(int(b)); area.append(c); title.append(d)
        vecs.append(np.array(v[1:-1].split(','), dtype=np.float32))
X = np.vstack(vecs)
X /= np.linalg.norm(X, axis=1, keepdims=True)
print('points', len(ids), 'dims', X.shape[1], 'read in %.0f s' % (time.time() - t), flush=True)

t = time.time()
Y = umap.UMAP(n_components=3, n_neighbors=30, min_dist=0.15, metric='cosine', random_state=24, low_memory=True).fit_transform(X)
print('umap in %.0f s' % (time.time() - t), flush=True)
Y = (Y - Y.mean(0)) / np.abs(Y - Y.mean(0)).max()  # into the unit cube

# Metrics on a fixed subset: how much of the meaning survives in three numbers
rng = np.random.default_rng(24)
sub = rng.choice(len(ids), 5000, replace=False)
metrics = {'trustworthiness_k10': float(trustworthiness(X[sub], Y[sub], n_neighbors=10, metric='cosine'))}
k = 10
nn_hi = NearestNeighbors(n_neighbors=k + 1, metric='cosine').fit(X).kneighbors(X[sub], return_distance=False)[:, 1:]
nn_lo = NearestNeighbors(n_neighbors=k + 1).fit(Y).kneighbors(Y[sub], return_distance=False)[:, 1:]
metrics['shared_of_10_nearest'] = float(np.mean([len(set(a) & set(b)) / k for a, b in zip(nn_hi, nn_lo)]))
ar = np.array(area)
known = ar != ''
_, counts = np.unique(ar[known], return_counts=True)
p = counts / counts.sum()
metrics['same_area_random_pair'] = float((p ** 2).sum())
for name, nn in (('same_area_10_nearest_vectors', nn_hi), ('same_area_10_nearest_map', nn_lo)):
    m = [np.mean(ar[n][ar[n] != ''] == ar[i]) for i, n in zip(sub, nn) if ar[i] != '' and (ar[n] != '').any()]
    metrics[name] = float(np.mean(m))
print(json.dumps(metrics, indent=1), flush=True)

Y.astype(np.float32).tofile(out + '/map.bin')
json.dump({'ids': ids, 'area': area, 'title': title, 'author': author, 'metrics': metrics},
          open(out + '/map.json', 'w', encoding='utf-8'), ensure_ascii=False)
print('written')