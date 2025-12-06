// script.js - optimized transfer selection by estimated time

// ----------------------
// 1. STATIC BUS ROUTE DATABASE (unchanged)
// ----------------------
const ROUTES = {
  bus1: [
    { name: "Air Force Area", coords: [26.253940, 73.039134] },
    { name: "Kamla Mehta Circle", coords: [26.265962, 73.033365] },
    { name: "Polytechnic College", coords: [26.266171, 73.024146] },
    { name: "Ritya Bharuji Circle", coords: [26.268752, 73.018868] },
    { name: "Medical Circle", coords: [26.271509, 73.008836] },
    { name: "Rotary Circle", coords: [26.276304, 73.002090] },
    { name: "Bombay Motor", coords: [26.278724, 72.999046] },
    { name: "Jalori Gate", coords: [26.284546, 73.015711] },
    { name: "Minarwa Complex", coords: [26.285515, 73.020338] },
    { name: "Railway Station Jodhpur", coords: [26.283880, 73.022068] } 
  ],
  bus2: [
    { name: "Paota Circle", coords: [26.294014, 73.039033] },
    { name: "Raj High Court", coords: [26.289940, 73.035650] },
    { name: "Inox / Mcd", coords: [26.289082, 73.029127] },
    { name: "Sojati Gate", coords: [26.288447, 73.025812] },
    { name: "Minarwa Complex", coords: [26.285515, 73.020338] },
    { name: "Jalori Gate", coords: [26.284546, 73.015711] },
    { name: "Sanichar Ji Ka Than", coords: [26.280583, 73.005095] },
    { name: "Bombay Motor", coords: [26.278724, 72.999046] },
    { name: "Akhaliya Circle", coords: [26.277629, 72.991340] },
    { name: "Pehla Puliya", coords: [26.273113, 72.979050] },
    { name: "Jeeva Jyoti Hospital", coords: [26.268832, 72.971543] },
    { name: "Bhati Ki Bawari (CHB)", coords: [26.266758, 72.966954] }
  ],
  bus6: [
    { name: "Paota Circle", coords: [26.294014, 73.039033] },
    { name: "Konark Circle", coords: [26.294689, 73.055415] },
    { name: "Kali Piyao (BJS)", coords: [26.298381, 73.058631] },
    { name: "Saran Nagar", coords: [26.309477, 73.087277] },
    { name: "Ramjan Ji Ka Hatha", coords: [26.312480, 73.094326] },
    { name: "Nandri Fata", coords: [26.315712, 73.100332] },
    { name: "Rajasthan Hospital", coords: [26.317678, 73.103971] },
    { name: "Sona Medihub Hospital", coords: [26.320638, 73.109663] },
    { name: "Khangta Hospital", coords: [26.321691, 73.111498] },
    { name: "Gattani Hospital", coords: [26.322138, 73.112200] },
    { name: "Khokhariya Fata", coords: [26.324499, 73.116916] },
    { name: "Banar Circle", coords: [26.338297, 73.146265] }
  ]
};

const BASE_FARE = 10;  // Rs
const FARE_PER_KM = 5; // Rs per km
const AVG_SPEED_KMPH = 30; // km/h (used to estimate travel time)

// ----------------------
// 2. INIT MAP
// ----------------------
const map = L.map("map").setView([26.2737, 73.0095], 12);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(map);

let currentMarkers = [];
let currentPolylines = [];

// helper color map
const BUS_COLORS = {
  BUS1: '#2563EB', // blue
  BUS2: '#059669', // green
  BUS6: '#DC2626'  // red
};

// ----------------------
// 3. UTIL: Haversine distance (km)
// ----------------------
function haversineKm([lat1, lon1], [lat2, lon2]) {
  const toRad = v => v * Math.PI / 180;
  const R = 6371; // km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat/2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

// ----------------------
// 4. UTIL: Sum route distance along consecutive stops (km)
// ----------------------
function distanceAlongStops(stopList, startIndex, endIndex) {
  // startIndex <= endIndex, indices into stopList array (objects with coords)
  let sum = 0;
  for (let k = startIndex; k < endIndex; k++) {
    const a = stopList[k].coords;
    const b = stopList[k+1].coords;
    sum += haversineKm(a, b);
  }
  return sum;
}

// ----------------------
// 5. FIND DIRECT ROUTE (unchanged, returns sliced stops with .bus)
// ----------------------
function findDirectRoute(source, dest) {
  for (const [busKey, stops] of Object.entries(ROUTES)) {
    const stopNames = stops.map(s => s.name);
    const i1 = stopNames.indexOf(source);
    const i2 = stopNames.indexOf(dest);

    if (i1 !== -1 && i2 !== -1) {
      // Forward direction → normal
      if (i1 < i2) {
        return stops.slice(i1, i2 + 1).map(s => ({ ...s, bus: busKey.toUpperCase() }));
      }

      // Reverse direction → return reversed slice
      if (i1 > i2) {
        const reversed = stops.slice(i2, i1 + 1).reverse();
        return reversed.map(s => ({ ...s, bus: busKey.toUpperCase() }));
      }
    }
  }

  return null;
}


// ----------------------
// 6. FIND ALL 1-TRANSFER OPTIONS (returns array of candidate routes)
// Each candidate: {firstBus, secondBus, transferStopName, segment1Stops[], segment2Stops[], estDistanceKm, estTimeHr}
// ----------------------
function findAllTransferOptions(source, dest) {
  const options = [];
  const buses = Object.entries(ROUTES);

  for (let i = 0; i < buses.length; i++) {
    for (let j = 0; j < buses.length; j++) {
      if (i === j) continue;
      const [busAKey, stopsA] = buses[i];
      const [busBKey, stopsB] = buses[j];

      const namesA = stopsA.map(s => s.name);
      const namesB = stopsB.map(s => s.name);

      if (!namesA.includes(source) || !namesB.includes(dest)) continue;

      // intersections (possible transfer points)
      const intersection = namesA.filter(n => namesB.includes(n));

      // Only consider the meaningful intersections (per your rules)
      // bus1<->bus2 => Jalori Gate allowed (if present)
      // bus2<->bus6 => Paota Circle or Bombay Motors Circle allowed
      // We'll just use intersection, but prioritize allowed transfer points first
      const allowed = intersection.filter(x => {
        // normalize the names for rule checks
        const nx = x.toLowerCase();
        if ((busAKey.toLowerCase() === 'bus1' && busBKey.toLowerCase() === 'bus2') ||
            (busAKey.toLowerCase() === 'bus2' && busBKey.toLowerCase() === 'bus1')) {
          return  nx.includes('minarwa') || nx.includes('jalori') || nx.includes('bombay') ;
        }
        if ((busAKey.toLowerCase() === 'bus2' && busBKey.toLowerCase() === 'bus6') ||
            (busAKey.toLowerCase() === 'bus6' && busBKey.toLowerCase() === 'bus2')) {
          return nx.includes('paota') 
        }
        
        // fallback: allow any intersection
        return true;
      });

      // if allowed list empty, try intersection as fallback
      // pick transfer stop closest to destination
      let transferCandidates = allowed.length > 0 ? allowed : intersection;
      if (transferCandidates.length > 1) {
        transferCandidates = transferCandidates.sort((a, b) => {
          const distA = haversineKm(
            stopsB[namesB.indexOf(a)].coords,
            stopsB[namesB.indexOf(dest)].coords
          );
          const distB = haversineKm(
            stopsB[namesB.indexOf(b)].coords,
            stopsB[namesB.indexOf(dest)].coords
          );
          return distA - distB; // nearest to destination first
        });
        transferCandidates = [transferCandidates[0]]; // keep only best
      }


      for (const transferStop of transferCandidates) {
        const idxSourceA = namesA.indexOf(source);
        const idxTransferA = namesA.indexOf(transferStop);
        const idxTransferB = namesB.indexOf(transferStop);
        const idxDestB = namesB.indexOf(dest);

        // Ensure ordering is correct: source -> transfer on A and transfer -> dest on B
        // segment1 (BUS A)
        const segment1 =
          idxSourceA <= idxTransferA
            ? stopsA.slice(idxSourceA, idxTransferA + 1)
            : stopsA.slice(idxTransferA, idxSourceA + 1).reverse();

        // segment2 (BUS B)
        const segment2 =
          idxTransferB <= idxDestB
            ? stopsB.slice(idxTransferB, idxDestB + 1)
            : stopsB.slice(idxDestB, idxTransferB + 1).reverse();

        // add bus labels
        const seg1 = segment1.map(s => ({ ...s, bus: busAKey.toUpperCase() }));
        const seg2 = segment2.map(s => ({ ...s, bus: busBKey.toUpperCase() }));


        // estimate distance/time using haversine along stops
        const dist1 = distanceAlongStops(stopsA, idxSourceA, idxTransferA);
        const dist2 = distanceAlongStops(stopsB, idxTransferB, idxDestB);
        const totalDist = dist1 + dist2;
        const totalTimeHr = totalDist / AVG_SPEED_KMPH;

        options.push({
          firstBus: busAKey.toUpperCase(),
          secondBus: busBKey.toUpperCase(),
          transferStop,
          segment1: seg1,
          segment2: seg2,

          estDistanceKm: totalDist,
          estTimeHr: totalTimeHr
        });
      }
    }
  }

  return options;
}

// ----------------------
// 7. SELECT BEST TRANSFER (least estimated time)
// ----------------------
function selectBestTransferOption(options) {
  if (!options || options.length === 0) return null;
  options.sort((a, b) => {
  // priority 1 → nearest transfer to destination
  const distA = haversineKm(
    ROUTES[b.secondBus.toLowerCase()].find(s => s.name === a.transferStop).coords,
    ROUTES[b.secondBus.toLowerCase()].find(s => s.name === dest).coords
  );
  const distB = haversineKm(
    ROUTES[b.secondBus.toLowerCase()].find(s => s.name === b.transferStop).coords,
    ROUTES[b.secondBus.toLowerCase()].find(s => s.name === dest).coords
  );
  if (distA !== distB) return distA - distB;

  // priority 2 → least travel time
  return a.estTimeHr - b.estTimeHr;
});

  return options[0];
}

// ----------------------
// 8. findBusRoute: returns direct route (array of stops w/ bus) OR best transfer route combined array
// Also returns meta about whether it was direct or transfer and transfer info
// ----------------------
function findBusRoute(source, dest) {
  // try direct
  const direct = findDirectRoute(source, dest);
  if (direct) {
    return { type: 'direct', route: direct };
  }

  // find transfer options
  const options = findAllTransferOptions(source, dest);
  if (options.length === 0) return null;

  const best = selectBestTransferOption(options);

  // Combine segments into single routeStops array, avoid duplicate transfer stop
  const combined = [...best.segment1, ...best.segment2.slice(1)];
  return {
    type: 'transfer',
    route: combined,
    transferInfo: {
      firstBus: best.firstBus,
      secondBus: best.secondBus,
      transferStop: best.transferStop,
      estDistanceKm: best.estDistanceKm,
      estTimeMin: Math.round(best.estTimeHr * 60)
    }
  };
}

// ----------------------
// 9. DRAW ROUTE & CALCULATE SEGMENTS (Renders UI like screenshot)
// This function now accepts routeResult which can be either the plain array (old callers) or the new object
// If passed object from findBusRoute, it will use meta info to show "Transfer" badge.
// ----------------------
async function drawRoute(routeResult) {
  // clear existing
  currentMarkers.forEach(m => map.removeLayer(m));
  currentPolylines.forEach(p => map.removeLayer(p));
  currentMarkers = [];
  currentPolylines = [];

  if (!routeResult) {
    document.getElementById('routeSummary').innerHTML = `<p class="muted">No route to display.</p>`;
    return;
  }

  // routeResult may be {type, route, transferInfo} or just an array (legacy)
  let routeStops = Array.isArray(routeResult) ? routeResult : routeResult.route;
  const isTransfer = typeof routeResult === 'object' && routeResult.type === 'transfer';
  const transferMeta = isTransfer ? routeResult.transferInfo : null;

  if (!routeStops || routeStops.length === 0) {
    document.getElementById('routeSummary').innerHTML = `<p class="muted">No route to display.</p>`;
    return;
  }

  let totalDistance = 0; // km
  let totalTime = 0; // hours

  // Build header & pills
  const busId = routeStops[0].bus || 'BUS';
  const headerTitle = isTransfer ? `${transferMeta.firstBus} → ${transferMeta.secondBus}` : `${busId} (${routeStops.length})`;
  const stopPills = routeStops.map(s => s.name);

  // We'll build step items while also plotting segments
  let previous = null;
  const stepItems = [];
  for (let i = 0; i < routeStops.length; i++) {
    const stop = routeStops[i];
    // add marker
    const marker = L.marker(stop.coords).addTo(map).bindPopup(stop.name);
    currentMarkers.push(marker);

    let segDistance = 0;
    let segTime = 0;

    if (previous) {
      // Using OSRM to draw detailed polyline and to get distance for display (non-blocking; if it fails we fall back to Haversine)
      const start = previous;
      const end = stop.coords;
      const url = `https://router.project-osrm.org/route/v1/driving/${start[1]},${start[0]};${end[1]},${end[0]}?overview=full&geometries=geojson`;

      try {
        const res = await fetch(url);
        const data = await res.json();
        if (data && data.routes && data.routes.length) {
          const r = data.routes[0];
          segDistance = r.distance / 1000; // km
          segTime = segDistance / AVG_SPEED_KMPH; // hours
          totalDistance += segDistance;
          totalTime += segTime;

          // draw polyline
          const coords = r.geometry.coordinates.map(c => [c[1], c[0]]);
          const color = BUS_COLORS[stop.bus] || '#1f2937';
          const poly = L.polyline(coords, { weight: 5, color: color, opacity: 0.85 }).addTo(map);
          currentPolylines.push(poly);
        } else {
          // fallback: haversine
          segDistance = haversineKm(previous, stop.coords);
          segTime = segDistance / AVG_SPEED_KMPH;
          totalDistance += segDistance;
          totalTime += segTime;
          const poly = L.polyline([previous, stop.coords], { weight: 4, dashArray: '6,6', color: '#999' }).addTo(map);
          currentPolylines.push(poly);
        }
      } catch (err) {
        // fallback to haversine
        segDistance = haversineKm(previous, stop.coords);
        segTime = segDistance / AVG_SPEED_KMPH;
        totalDistance += segDistance;
        totalTime += segTime;
        const poly = L.polyline([previous, stop.coords], { weight: 4, dashArray: '6,6', color: '#999' }).addTo(map);
        currentPolylines.push(poly);
      }
    }

    // detect transfer (bus change)
    const isTransferPoint = (i < routeStops.length - 1) && (stop.bus !== routeStops[i + 1].bus);

    stepItems.push({
      name: stop.name,
      bus: stop.bus,
      timeFromPrevMin: segTime ? Math.round(segTime * 60) : null,
      distFromPrevKm: segDistance ? segDistance : null,
      isTransfer: isTransferPoint
    });

    previous = stop.coords;
  }

  // Compose the UI HTML
  const routeSummaryEl = document.getElementById('routeSummary');
  routeSummaryEl.innerHTML = ''; // clear

  const card = document.createElement('div');
  card.className = 'route-card';

  // Head
  const head = document.createElement('div');
  head.className = 'route-head';
  head.innerHTML = `
    <div>
      <div style="font-weight:700;font-size:15px">${headerTitle}</div>
      <div class="route-meta">${(totalTime*60).toFixed(0)} min • ${totalDistance.toFixed(2)} km • Fare: ₹${(BASE_FARE + totalDistance * FARE_PER_KM).toFixed(0)}</div>
      ${isTransfer ? `<div style="font-size:13px;color:#92400e;margin-top:6px"><strong>Transfer at:</strong> ${transferMeta.transferStop} • Est time: ${transferMeta.estTimeMin} min</div>` : ''}
    </div>
    <div style="text-align:right">
      <div style="font-size:13px;color:var(--muted)">${isTransfer ? 'Transfer Route' : 'Direct Bus'}</div>
    </div>
  `;
  card.appendChild(head);

  // Stop pills (show first 6, then +N more)
  const stopsWrap = document.createElement('div');
  stopsWrap.className = 'route-stops';
  const MAX_PILLS = 6;
  stopPills.slice(0, MAX_PILLS).forEach(s => {
    const pill = document.createElement('span');
    pill.className = 'stop-pill';
    pill.textContent = s;
    stopsWrap.appendChild(pill);
  });
  if (stopPills.length > MAX_PILLS) {
    const more = document.createElement('span');
    more.className = 'stop-pill';
    more.textContent = `+${stopPills.length - MAX_PILLS} more`;
    stopsWrap.appendChild(more);
  }
  card.appendChild(stopsWrap);

  // Small stats row
  const statsRow = document.createElement('div');
  statsRow.className = 'route-stats';
  statsRow.innerHTML = `
    <div class="stat-small"><strong>Est:</strong> ${(totalTime*60).toFixed(0)} min</div>
    <div class="stat-small"><strong>Dist:</strong> ${totalDistance.toFixed(2)} km</div>
    <div class="stat-small"><strong>Fare:</strong> ₹${(BASE_FARE + totalDistance * FARE_PER_KM).toFixed(0)}</div>
  `;
  card.appendChild(statsRow);

  // Step list
  const stepList = document.createElement('div');
  stepList.className = 'step-list';
  for (let i = 0; i < stepItems.length; i++) {
    const s = stepItems[i];
    const item = document.createElement('div');
    item.className = 'step-item' + (s.isTransfer ? ' transfer' : '');
    item.style.borderLeftColor = s.isTransfer ? 'var(--accent)' : 'transparent';
    item.innerHTML = `
      <div class="time">${s.timeFromPrevMin ? s.timeFromPrevMin + ' min' : ''}</div>
      <div>
        <div class="stop-name">${s.name}</div>
        <div class="stop-meta">${s.distFromPrevKm ? s.distFromPrevKm.toFixed(2) + ' km from previous' : (i === 0 ? 'Start' : '')}</div>
        ${s.isTransfer ? `<div style="font-size:12px;color:#8a6c00;margin-top:6px"><strong>Transfer:</strong> Change to next bus at ${s.name}</div>` : ''}
      </div>
    `;
    stepList.appendChild(item);
  }
  card.appendChild(stepList);

  routeSummaryEl.appendChild(card);

  // Fit map to markers
  if (currentMarkers.length) {
    const group = new L.featureGroup(currentMarkers);
    map.fitBounds(group.getBounds(), { padding: [50, 50] });
  }
}

// ----------------------
// 10. POPULATE STOP NAMES & UI INIT (dedupe using names)
// ----------------------
const stopsListEl = document.getElementById("stopsList");
const allStops = Object.values(ROUTES).flat();
const uniqueStopsMap = new Map();
allStops.forEach(s => {
  if (!uniqueStopsMap.has(s.name)) uniqueStopsMap.set(s.name, s);
});
const uniqueStops = Array.from(uniqueStopsMap.values());

uniqueStops.forEach(stop => {
  const option = document.createElement("option");
  option.value = stop.name;
  stopsListEl.appendChild(option);
});

// Stats
document.getElementById('busCount').textContent = Object.keys(ROUTES).length;
document.getElementById('localityCount').textContent = uniqueStops.length;

// ----------------------
// 11. FORM LOGIC (search + swap) — uses optimized transfer selection
// ----------------------
document.getElementById("findRouteBtn").addEventListener("click", async (e) => {
  e.preventDefault();
  const source = document.getElementById("source").value.trim();
  const dest = document.getElementById("destination").value.trim();

  if (!source || !dest) {
    document.getElementById("routeSummary").innerHTML = `<p class="muted">Please enter both source and destination.</p>`;
    return;
  }

  // try direct
  let found = findBusRoute(source, dest);
  if (!found) {
    // No direct or transfer found
    document.getElementById("routeSummary").innerHTML = `<p style="color:#b91c1c;font-weight:600;">❌ There’s no route between these two destinations.</p>`;
    return;
  }

  await drawRoute(found);
});

document.getElementById("swapBtn").addEventListener("click", () => {
  const s = document.getElementById("source");
  const d = document.getElementById("destination");
  const tmp = s.value;
  s.value = d.value;
  d.value = tmp;
});

// clear map
document.getElementById("clearBtn").addEventListener("click", () => {
  currentMarkers.forEach(m => map.removeLayer(m));
  currentPolylines.forEach(p => map.removeLayer(p));
  currentMarkers = [];
  currentPolylines = [];
  document.getElementById("routeSummary").innerHTML = `<p class="muted">Search for source and destination to see route details here.</p>`;
  map.setView([26.2737, 73.0095], 12);
});

// autopopulate year
document.getElementById('year').textContent = new Date().getFullYear();
