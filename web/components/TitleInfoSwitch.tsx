import {
  TITLE_INFO_LABEL,
  TITLE_INFO_MODES,
  TITLE_INFO_OPTION_HINTS,
  TITLE_INFO_OPTION_LABELS,
  type TitleInfoMode,
} from "../viewModel/titleInfo";
import { SegmentedRadio } from "./SegmentedRadio";

const LABEL_ID = "title-info-label";
const OPTIONS = TITLE_INFO_MODES.map((id) => ({
  id,
  label: TITLE_INFO_OPTION_LABELS[id],
  hint: TITLE_INFO_OPTION_HINTS[id],
}));

/**
 * "Title info: Auto / On / Off". A three-way radio group: Tab reaches the selected option, the arrow keys, Home and
 * End move between the options. The focus ring is the global one (DESIGN.md section 5); it is never removed here.
 */
export function TitleInfoSwitch({ mode, onChange }: { mode: TitleInfoMode; onChange: (mode: TitleInfoMode) => void }) {
  return (
    <div className="flex items-center gap-3">
      <span id={LABEL_ID} className="type-label text-text-2">
        {TITLE_INFO_LABEL}
      </span>
      <SegmentedRadio
        options={OPTIONS}
        value={mode}
        onChange={onChange}
        ariaLabelledBy={LABEL_ID}
        groupClassName="flex gap-1"
        buttonSize="md"
      />
    </div>
  );
}
