import { useEffect, useState } from "react";
import api from "../../../../utils/api";
import type { ClueConfigResponse, ClueResponse } from "../../../../types/api";

export type ClueGameType = "champion" | "skin" | "ability" | "splash";

export type ClueEndpoint = {
  endpoint: string;
  type: string;
  label: string;
  thresholdKey: string;
};

type ClueThresholds = Record<string, Record<string, number>>;

type ClueData = NonNullable<
  Extract<ClueResponse, { status: "success" }>["clue"]
>;

type ClueBoxProps = {
  guessCount: number;
  gameType: ClueGameType;
  clueEndpoints: ClueEndpoint[];
  // A new player's own thresholds, which are shown from the first guess on.
  newPlayerThresholds?: Record<string, number> | undefined;
};

export default function ClueBox({
  guessCount,
  gameType,
  clueEndpoints,
  newPlayerThresholds,
}: ClueBoxProps) {
  const [clueThresholds, setClueThresholds] = useState<ClueThresholds | null>(
    null,
  );
  const [configLoaded, setConfigLoaded] = useState(false);
  const [clueData, setClueData] = useState<Record<string, ClueData>>({});
  const [activeClue, setActiveClue] = useState<string | null>(null);

  const FetchClueConfig = () => {
    api
      .get<ClueConfigResponse>("/config")
      .then((response) => {
        if (response.data.status === "success") {
          setClueThresholds(response.data.config.clue);
          setConfigLoaded(true);
        }
      })
      .catch((error) => {
        console.log("Error fetching clue config:", error);
        // Fallback to defaults if config fetch fails
        setClueThresholds({
          champion: { abilityClueThreshold: 5, splashClueThreshold: 12 },
          ability: { splashClueThreshold: 8 },
          splash: { abilityClueThreshold: 8 },
        });
        setConfigLoaded(true);
      });
  };

  useEffect(() => {
    FetchClueConfig();
  }, []);

  const FetchClue = (endpoint: string, clueType: string) => {
    if (clueData[clueType]) {
      // Already fetched, just toggle
      setActiveClue(activeClue === clueType ? null : clueType);
      return;
    }

    api
      .get<ClueResponse>(endpoint)
      .then((response) => {
        if (response.data.status === "success" && response.data.clue) {
          const clue = response.data.clue;
          setClueData((prev) => ({ ...prev, [clueType]: clue }));
          setActiveClue(clueType);
        }
      })
      .catch((error) => {
        console.log(`Error fetching ${clueType} clue:`, error);
      });
  };

  const toggleClue = (endpoint: string, clueType: string) => {
    if (activeClue === clueType) {
      // Hide current clue
      setActiveClue(null);
    } else {
      // Show this clue (and hide others)
      if (!clueData[clueType]) {
        FetchClue(endpoint, clueType);
      } else {
        setActiveClue(clueType);
      }
    }
  };

  const getThreshold = (thresholdKey: string): number => {
    return (
      newPlayerThresholds?.[thresholdKey] ??
      clueThresholds?.[gameType]?.[thresholdKey] ??
      999
    );
  };

  if (!configLoaded || !clueThresholds) return null;

  if (guessCount < 2 && !newPlayerThresholds) return null;

  return (
    <div className="d-flex justify-content-center mb-4">
      <div className="card" id="clue-box">
        <div className="card-body text-center">
          <h2 className="h5 card-title">💡 Clues</h2>

          <div className="d-flex justify-content-center flex-wrap gap-2 mb-3 mt-4">
            {clueEndpoints.map((clueConfig) => {
              const threshold = getThreshold(clueConfig.thresholdKey);
              const isUnlocked = guessCount >= threshold;
              const isActive = activeClue === clueConfig.type;

              return (
                <button
                  type="button"
                  key={clueConfig.type}
                  className={`btn ${isUnlocked ? "btn-dark" : "btn-secondary"}`}
                  onClick={() =>
                    toggleClue(clueConfig.endpoint, clueConfig.type)
                  }
                  disabled={!isUnlocked}
                  style={{ minWidth: "150px" }}
                >
                  {isUnlocked
                    ? isActive
                      ? `Hide ${clueConfig.label}`
                      : `Show ${clueConfig.label}`
                    : newPlayerThresholds
                      ? `${clueConfig.label} in ${threshold - guessCount} ${threshold - guessCount === 1 ? "guess" : "guesses"}`
                      : `${clueConfig.label} (${threshold - guessCount} more)`}
                </button>
              );
            })}
          </div>

          {activeClue && clueData[activeClue] && (
            <div className="mt-3 mb-3">
              <p className="text-muted mb-2">
                {clueEndpoints.find((c) => c.type === activeClue)?.label}:
              </p>
              <img
                src={`data:image/webp;base64,${clueData[activeClue].data}`}
                alt={`${activeClue} clue`}
                style={{
                  maxWidth: "100%",
                  height: "auto",
                  borderRadius: "8px",
                  border: "2px solid #dee2e6",
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
