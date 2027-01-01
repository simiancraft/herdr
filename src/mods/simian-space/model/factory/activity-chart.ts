/** Fourteen local days, ending today. The charts of all factories share one maximum. */
export function activityChartOptions(
  id: string,
  now: number,
  history: { merged: readonly number[]; closed: readonly number[] },
  width: number,
  height: number,
  maximum: number,
) {
  const dates = Array.from({ length: 14 }, (_, i) => {
    const date = new Date(now);
    date.setDate(date.getDate() - 13 + i);
    return date;
  });
  return {
    id,
    width,
    height,
    domainMax: maximum,
    markSubpixel: true,
    integer: true,
    categories: dates.map((d) => String(d.getDate())),
    series: [
      { id: 'merged', label: 'Merged PRs', values: history.merged },
      { id: 'closed', label: 'Closed issues', values: history.closed },
    ],
    categoryTooltip: (i: number) =>
      `${dates[i]?.toDateString()} · ${history.merged[i] ?? 0} merged PRs · ${history.closed[i] ?? 0} closed issues`,

    showValues: false,
    showLegend: false,
    showTooltip: false,
  };
}
