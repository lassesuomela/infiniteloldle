type State = { blurMode: string };
type Action = { type: string };

export const setDefaultBlur = (): Action => {
  throw new Error("not implemented");
};

export const setBlockyBlur = (): Action => {
  throw new Error("not implemented");
};

const reducer = (state: State | undefined, action: Action): State => {
  throw new Error("not implemented");
};

export default reducer;
