import type {
  ApiErrorResponse,
  ApiSuccess,
  ChampionsResponse,
  GuessBody,
  ItemsResponse,
} from "../../../../types/api";
import api from "../../../../utils/api";
import { toChampionOptions } from "../champion/championOptions";

export const fetchChampionOptions = () =>
  api
    .get<ChampionsResponse>("/champions")
    .then(({ data }) =>
      data.status === "success" ? toChampionOptions(data.champions) : null,
    );

export const itemOptionsLoader = (endpoint: "/items" | "/oldItems") => () =>
  api
    .get<ItemsResponse>(endpoint)
    .then(({ data }) =>
      data.status === "success"
        ? data.items
            .map((item) => ({ value: item.value, label: item.value }))
            .sort((a, b) => a.value.localeCompare(b.value))
        : null,
    );

export const imageLoader =
  <Result extends string | number>(
    endpoint: string,
    toSrc: (result: Result) => string,
  ) =>
  () =>
    api
      .get<ApiSuccess<{ result: Result }> | ApiErrorResponse>(endpoint)
      .then(({ data }) =>
        data.status === "success" && data.result ? toSrc(data.result) : null,
      );

export const base64Image = (data: string) => `data:image/webp;base64,${data}`;

export const postGuess = <Response>(endpoint: string, guess: string) =>
  api
    .post<Response>(endpoint, { guess } satisfies GuessBody)
    .then(({ data }) => data);
