<template>
  <div class="frequency-table-wrap">
    <table class="frequency-table">
      <caption class="frequency-table__caption">Kostnad per år för en, två, tre och fyra putsningar, efter RUT-avdrag</caption>
      <thead>
        <tr>
          <th scope="col">Bostad</th>
          <th v-for="column in columns" :key="column.visits" scope="col">{{ column.label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in priceRows" :key="row.id">
          <th scope="row">{{ formatLabel(row.label) }}</th>
          <td v-for="column in columns" :key="column.visits" :data-label="column.label">
            {{ formatRange(row.min * column.visits, row.max * column.visits) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import { formatLabel, formatRange, priceRows } from 'src/data/prices';

// Yearly cost at the ordinary price list. The subscription discount varies
// with interval and home, so it is not included and the page says so.
const columns = [
  { visits: 1, label: 'Engångsputs' },
  { visits: 2, label: '2 gånger per år' },
  { visits: 3, label: '3 gånger per år' },
  { visits: 4, label: '4 gånger per år' },
];

export default defineComponent({
  name: 'FrequencyTable',
  setup() {
    return { columns, priceRows, formatLabel, formatRange };
  },
});
</script>

<style scoped>
.frequency-table-wrap {
  width: 100%;
  margin-top: 1.25rem;
}

.frequency-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.95rem;
}

.frequency-table th,
.frequency-table td {
  padding: 0.7rem 1rem;
  text-align: left;
  border-bottom: 1px solid rgba(69, 90, 100, 0.16);
}

.frequency-table td {
  white-space: nowrap;
}

.frequency-table__caption {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

/* Five columns do not fit below tablet width: show each home as a small block. */
@media (max-width: 767px) {
  .frequency-table thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
  }

  .frequency-table tr,
  .frequency-table tbody th {
    display: block;
  }

  .frequency-table tbody th,
  .frequency-table td {
    padding: 0.35rem 0;
    border-bottom: 0;
  }

  .frequency-table tbody tr {
    padding: 0.6rem 0;
    border-bottom: 1px solid rgba(69, 90, 100, 0.16);
  }

  .frequency-table td {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
  }

  .frequency-table td::before {
    content: attr(data-label);
  }
}
</style>
